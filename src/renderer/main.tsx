import './styles.css';
import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorBoundary, EditorFailure } from './EditorBoundary.tsx';
import { Panel } from './Panel.tsx';
import { Overlay } from './Overlay.tsx';
import { SettingsWindow } from './SettingsWindow.tsx';
const Studio = lazy(() => import('./studio/Studio.tsx'));
const mode = window.companion ? new URLSearchParams(location.search).get('mode') : 'studio';
if (mode === 'studio') document.title = '指引工作台 · Teach me, Agent';
if (mode === 'settings') document.title = 'Teach me, Agent · 设置';
document.body.className =
  mode === 'studio'
    ? 'studio-body'
    : mode === 'overlay'
      ? 'overlay-body'
      : mode === 'settings'
        ? 'settings-body'
        : '';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {mode === 'studio' ? (
      <EditorBoundary fallback={<EditorFailure name="指引工作台" />}>
        <Suspense fallback={<p className="loading">正在打开指引工作台…</p>}>
          <Studio />
        </Suspense>
      </EditorBoundary>
    ) : mode === 'overlay' ? (
      <Overlay />
    ) : mode === 'settings' ? (
      <SettingsWindow />
    ) : (
      <Panel />
    )}
  </StrictMode>,
);
