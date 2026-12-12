import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Panel } from './Panel.tsx';
import { Overlay } from './Overlay.tsx';
import { SettingsWindow } from './SettingsWindow.tsx';
import './styles.css';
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
      <Suspense fallback={<p className="loading">正在打开指引工作台…</p>}>
        <Studio />
      </Suspense>
    ) : mode === 'overlay' ? (
      <Overlay />
    ) : mode === 'settings' ? (
      <SettingsWindow />
    ) : (
      <Panel />
    )}
  </StrictMode>,
);
