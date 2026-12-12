import { useEffect, useRef } from 'react';
import type { Action, Snapshot } from '../shared/protocol.ts';

export function useMicrophone(state: Snapshot | null, act: (action: Action) => void) {
  const current = useRef(state);
  current.current = state;
  const id = state?.voice.id;
  const recording = state?.voice.phase === 'recording' && !state.recovery.active;
  const engine = state?.settings.voice.engine;
  useEffect(() => {
    if (!recording || !id || engine === 'system') return;
    let disposed = false;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    const stopTracks = () => {
      stream?.getTracks().forEach((track) => track.stop());
    };
    const report = (error: string) => {
      stopTracks();
      if (current.current?.voice.id === id) act({ type: 'voice-error', id, error });
    };
    Promise.resolve()
      .then(() => navigator.mediaDevices.getUserMedia({ audio: true }))
      .then((value) => {
        stream = value;
        if (disposed) {
          stopTracks();
          return;
        }
        recorder = new MediaRecorder(stream);
        recorder.onerror = () => report('录音失败，请检查麦克风后重试');
        for (const track of stream.getAudioTracks()) {
          track.onended = () => {
            if (!disposed) report('麦克风已断开，请重新连接后重试');
          };
        }
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data);
        };
        recorder.onstop = async () => {
          try {
            if (current.current?.voice.id !== id || current.current.voice.phase !== 'transcribing')
              return;
            const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
            const data = new Uint8Array(await blob.arrayBuffer());
            if (current.current?.voice.id !== id || current.current.voice.phase !== 'transcribing')
              return;
            if (!data.byteLength) throw new Error('未收到录音，请按住再说话');
            if (data.byteLength > 8 * 1024 * 1024) throw new Error('录音过长，请缩短后重试');
            act({ type: 'voice-audio', id, mime: blob.type, data });
          } catch (e) {
            act({ type: 'voice-error', id, error: (e as Error).message });
          } finally {
            stopTracks();
          }
        };
        recorder.start();
      })
      .catch((e) => {
        stopTracks();
        if (!disposed) act({ type: 'voice-error', id, error: `无法访问麦克风：${e.message}` });
      });
    return () => {
      disposed = true;
      try {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        else if (!recorder && current.current?.voice.phase === 'transcribing')
          report('麦克风还未就绪，请按住再说话');
      } catch {
        report('无法完成录音，请重试');
      } finally {
        stopTracks();
      }
    };
  }, [recording, id, engine, act]);
}
