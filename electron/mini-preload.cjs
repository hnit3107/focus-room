const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('miniTimerBridge', {
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('mini-timer:state', listener);
    return () => {
      ipcRenderer.removeListener('mini-timer:state', listener);
    };
  },
  sendAction: (action) => {
    ipcRenderer.send('mini-timer:action', action);
  },
});
