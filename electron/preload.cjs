const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopApp', {
  isDesktop: true,
  platform: process.platform,
  syncTimerState: (state) => {
    ipcRenderer.send('timer:state', state);
  },
  enterBackgroundMiniMode: () => {
    ipcRenderer.send('window:enter-mini-mode');
  },
  setMinimizeToMiniTimer: (enabled) => {
    ipcRenderer.send('settings:minimize-to-mini', Boolean(enabled));
  },
  onMiniCommand: (callback) => {
    const listener = (_event, command) => callback(command);
    ipcRenderer.on('timer:command', listener);
    return () => {
      ipcRenderer.removeListener('timer:command', listener);
    };
  },
  controlYoutube: (payload) => ipcRenderer.invoke('youtube:control', payload),
});
