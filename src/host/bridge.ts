import { ipcMain } from 'electron';
import { actionSchema, type Snapshot, type Action } from '../shared/protocol.ts';
import { project, type Role } from './projection.ts';

interface Host {
  senderRole(sender: Electron.WebContents): Role;
  snapshot(): Snapshot;
  action(a: Action): Promise<Snapshot>;
  ready(): void;
  generation(): number;
  failed(error: unknown, generation: number): void;
}
function validate(value: unknown, role: Role) {
  const checked = actionSchema.safeParse(value);
  if (!checked.success) throw new Error(checked.error.issues[0].message);
  const action = checked.data;
  if (
    role === 'settings' &&
    !['settings', 'settings-focus', 'settings-drag', 'select-display'].includes(action.type)
  )
    throw new Error('settings action rejected');
  if (action.type === 'settings-drag' && role !== 'settings')
    throw new Error('settings drag sender rejected');
  if (role === 'overlay' && !['board-change', 'edit'].includes(action.type))
    throw new Error('overlay action rejected');
  if (action.type === 'board-change' && role !== 'overlay')
    throw new Error('board sender rejected');
  return action;
}

export function bindBridge(host: Host) {
  const roleFor = (e: Electron.IpcMainInvokeEvent) => {
    if (e.senderFrame !== e.sender.mainFrame) throw new Error('unknown sender');
    return host.senderRole(e.sender);
  };
  ipcMain.handle('companion:snapshot', (e) => {
    const role = roleFor(e);
    if (role === 'panel') host.ready();
    return project(host.snapshot(), role);
  });
  ipcMain.handle('companion:action', async (e, value) => {
    const role = roleFor(e);
    const action = validate(value, role);
    const generation = host.generation();
    try {
      return project(await host.action(action), role);
    } catch (error) {
      if (role !== 'settings') host.failed(error, generation);
      throw error;
    }
  });
}
