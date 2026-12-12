import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { parseScene } from '../src/core/scene.ts';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || chromium.executablePath(),
  });
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (response) => {
    if (!response.ok()) errors.push(response.url());
  });
  page.setDefaultTimeout(7000);
  await page.goto(server.resolvedUrls.local[0]);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const download = async (name) => {
    const result = page.waitForEvent('download');
    await button(name).click();
    return fs.readFile(await (await result).path());
  };
  const sheet = page.locator('.artboard');
  const rows = page.locator('.layer-name');
  await sheet.locator('img').evaluate((image) => image.decode());
  const drag = async () => {
    const { x, y, width, height } = await sheet.boundingBox();
    await page.mouse.move(x + width * 0.25, y + height * 0.75);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.5, y + height * 0.5, { steps: 8 });
    await page.mouse.up();
  };
  await button('上手练习').click();
  await drag();
  assert.equal(await rows.count(), 3);
  await page.getByLabel('教学说明').fill('找到第三处提示');
  await button('预览').click();
  assert.equal(await page.locator('.preview-caption p').innerText(), '找到第三处提示');
  const png = await download('导出图片');
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 640);
  const pink = await page.evaluate(async (encoded) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(380, 395, 10, 10).data;
    return pixels.some(
      (red, i) => i % 4 === 0 && red > 245 && pixels[i + 1] < 90 && pixels[i + 2] > 110,
    );
  }, png.toString('base64'));
  assert.ok(pink, 'the exported PNG must contain the drawn arrow at the original pixel location');
  await button('返回编辑').click();
  await page.locator('summary').click();
  await page.getByLabel('绑定截图编号').fill('s9');
  const data = parseScene(JSON.parse((await download('下载 JSON')).toString()));
  assert.equal(data.shot, 's9');
  assert.equal(data.say, '找到第三处提示');
  const arrow = data.items.at(-1);
  assert.equal(arrow.type, 'arrow');
  assert.ok(Math.abs(arrow.from[0] - 256) <= 1 && Math.abs(arrow.to[1] - 320) <= 1);
  await button('删除标注 3').click();
  assert.equal(await rows.count(), 2);
  await button('撤销').click();
  assert.equal(await rows.count(), 3);
  await button('重做').click();
  assert.equal(await rows.count(), 2);
  const file = page.locator('input[type=file]');
  await file.setInputFiles({
    name: 'broken.png',
    mimeType: 'image/png',
    buffer: Buffer.from('invalid'),
  });
  await page.getByText(/无法读取图片/).waitFor();
  assert.equal(await rows.count(), 2);
  page.once('dialog', (d) => d.accept());
  await file.setInputFiles({ name: 's9.png', mimeType: 'image/png', buffer: png });
  await page.getByText('s9.png').waitFor();
  assert.equal(await rows.count(), 0);
  await button('矩形框').click();
  await drag();
  assert.equal(await rows.count(), 1);
  await page.setViewportSize({ width: 390, height: 760 });
  await page.locator('.inspector').waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.ok(await sheet.isVisible());
  assert.deepEqual(errors, []);
  const recovery = await browser.newPage();
  recovery.setDefaultTimeout(7000);
  // Block both the preload and the import until the user retries.
  await recovery.route('**/Studio-*.js', (route) => route.abort());
  await recovery.goto(server.resolvedUrls.local[0]);
  await recovery.getByText('无法打开指引工作台').waitFor();
  await recovery.unroute('**/Studio-*.js');
  await recovery.getByRole('button', { name: '重新加载' }).click();
  await recovery.locator('.artboard').waitFor();
  console.log('PASS · failed Studio module shows a recovery action and reloads');
  console.log(
    'PASS · Studio drawing, PNG pixels, JSON round trip, undo/redo, failed and valid import, narrow layout',
  );
} finally {
  await browser?.close();
  await server.close();
}
