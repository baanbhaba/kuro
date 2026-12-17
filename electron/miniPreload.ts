import { contextBridge, ipcRenderer } from 'electron';

const miniAPI = {
  toggleMiniPlayer: () => ipcRenderer.invoke('window:toggleMiniPlayer'),
  resizeMiniPlayer: (expanded: boolean) => ipcRenderer.send('window:resizeMiniPlayer', expanded),
  requestMiniState: () => ipcRenderer.send('mini:requestState'),
  sendMiniCommand: (action: string, payload?: unknown) =>
    ipcRenderer.send('mini:command', { action, payload }),
  onMiniSyncState: (cb: (snapshot: unknown) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: unknown) => cb(data);
    ipcRenderer.on('mini:stateUpdated', handler);
    return () => ipcRenderer.removeListener('mini:stateUpdated', handler);
  },
};

contextBridge.exposeInMainWorld('playerAPI', miniAPI);
