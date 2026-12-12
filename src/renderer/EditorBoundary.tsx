import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode; fallback: ReactNode };

// Keep the desktop controls and guides mounted if an optional editor fails to load or render.
export class EditorBoundary extends Component<Props> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function EditorFailure({ name, close }: { name: string; close?: () => void }) {
  return (
    <div className="editor-failure" role="alert">
      <strong>无法打开{name}</strong>
      <p>请重新加载。若仍然失败，请确认应用已完整构建。</p>
      <div className="row">
        {close && <button onClick={close}>退出画板</button>}
        <button className="primary" onClick={() => location.reload()}>
          重新加载
        </button>
      </div>
    </div>
  );
}
