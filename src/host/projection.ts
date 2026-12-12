import type { Message, PanelMessage, Snapshot } from '../shared/protocol.ts';

// Attachment paths and display geometry stay with the host and the CLI.
export class Timeline {
  private source: Message[] | null = null;
  private entries: PanelMessage[] = [];
  project(messages: Message[] | undefined) {
    if (!messages) return [];
    if (this.source !== messages) {
      this.source = messages;
      this.entries = [];
    }
    const last = this.entries.at(-1);
    if (last && messages[last.id - 1].text !== last.text) {
      this.entries[last.id - 1] = { ...last, text: messages[last.id - 1].text };
    }
    for (let i = this.entries.length; i < messages.length; i++) {
      const { shots, ...message } = messages[i];
      this.entries.push({ ...message, attachmentCount: shots.length });
    }
    return this.entries;
  }
}

export type Role = 'panel' | 'overlay' | 'settings';

export function project(state: Snapshot, role: Role): Snapshot {
  if (role === 'panel') return state;
  return {
    ...state,
    messages: [],
    guides: role === 'overlay' ? state.guides : [],
    input: { phase: 'idle', turnId: null, error: null },
    voice: { phase: 'idle', id: null, text: '', error: null },
    connection: null,
    capture: null,
    session: role === 'settings' ? state.session : null,
    panelTransition: null,
    error: null,
    settings:
      role === 'overlay'
        ? { ...state.settings, voice: { ...state.settings.voice, customUrl: '', localCommand: '' } }
        : state.settings,
  };
}
