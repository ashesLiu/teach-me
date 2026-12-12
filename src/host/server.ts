import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import { z } from 'zod';

export interface LessonRequest {
  route: string;
  data: Record<string, unknown>;
  token: string | undefined;
  signal: AbortSignal;
}
type Handler = (request: LessonRequest) => Promise<unknown>;

async function body(req: IncomingMessage) {
  let count = 0;
  const chunks: Buffer[] = [];
  for await (const data of req) {
    count += data.length;
    if (count > 512 * 1024) throw new Error('请求过大');
    chunks.push(Buffer.from(data));
  }
  const value = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('请求需要 JSON 对象');
  return value as Record<string, unknown>;
}

export async function startServer(endpointFile: string, handler: Handler) {
  const auth = randomBytes(24).toString('hex');
  const server = createServer(async (req, res) => {
    const respond = (code: number, value: unknown) => {
      if (res.destroyed) return;
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    if (req.headers['x-companion-token'] !== auth)
      return respond(401, { error: 'authentication required' });
    if (req.method !== 'POST') return respond(405, { error: 'POST required' });
    const controller = new AbortController();
    const disconnected = () => {
      if (!res.writableEnded) controller.abort(new Error('连接请求已取消'));
    };
    res.once('close', disconnected);
    try {
      const route = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      const data = await body(req);
      const token = req.headers['x-session-token'];
      controller.signal.throwIfAborted();
      const result = await handler({
        route,
        data,
        token: typeof token === 'string' ? token : undefined,
        signal: controller.signal,
      });
      if (result === undefined) respond(404, { error: 'unknown route' });
      else respond(200, result);
    } catch (e) {
      const error =
        e instanceof z.ZodError
          ? e.issues
              .map((i) => [i.path.join('.'), i.message].filter(Boolean).join(' · '))
              .join(' / ')
          : e instanceof Error
            ? e.message
            : String(e);
      respond(400, { error });
    } finally {
      res.removeListener('close', disconnected);
    }
  });
  // Request upload has a bound. A completed request may long-poll for eight minutes.
  server.requestTimeout = 30_000;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('server failed');
    await fs.writeFile(
      endpointFile,
      JSON.stringify({ pid: process.pid, port: address.port, token: auth }),
      { mode: 0o600 },
    );
    return server;
  } catch (e) {
    server.close();
    throw e;
  }
}
