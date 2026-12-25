const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, shell } = require('electron');

const PREFERRED_PORT = 41731;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

let mainWindow = null;
let miniWindow = null;
let tray = null;
let staticServer = null;
let appOrigin = null;
let isQuitting = false;
let minimizeToMiniTimer = true;
let miniPosition = null;
let prevAlarmRinging = false;
let lastTimerState = {
  timeText: '25:00',
  mode: 'focus',
  modeLabel: 'Tập trung',
  status: 'idle',
  progress: 0,
  alarmRinging: false,
  alarmMessage: null,
  theme: 'dark',
};

// Allow offline Web Audio & YouTube audio without extra autoplay blocks
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function listenOnPort(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function createStaticServer(distDir) {
  const resolvedRoot = path.resolve(distDir);
  const indexHtmlPath = path.join(resolvedRoot, 'index.html');

  const server = http.createServer((req, res) => {
    if (!req.url) {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    let reqPathname = '/';
    try {
      const parsed = new URL(req.url, 'http://127.0.0.1');
      reqPathname = decodeURIComponent(parsed.pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    const relativeTarget = reqPathname === '/' ? 'index.html' : reqPathname.replace(/^\/+/, '');
    let candidatePath = path.resolve(resolvedRoot, relativeTarget);

    // Block path traversal outside dist/
    if (
      candidatePath !== resolvedRoot &&
      !candidatePath.startsWith(resolvedRoot + path.sep)
    ) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(candidatePath, (err, stats) => {
      if (err || !stats.isFile()) {
        // SPA fallback for extensionless routes
        if (!path.extname(candidatePath)) {
          candidatePath = indexHtmlPath;
        } else {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
      }

      fs.readFile(candidatePath, (readErr, data) => {
        if (readErr) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(candidatePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        });
        res.end(data);
      });
    });
  });

  let boundPort;
  try {
    boundPort = await listenOnPort(server, PREFERRED_PORT);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      boundPort = await listenOnPort(server, 0);
    } else {
      throw err;
    }
  }

  return { server, origin: `http://127.0.0.1:${boundPort}` };
}

function isSafeExternalUrl(url) {
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:');
}

function isAppUrl(url) {
  if (!appOrigin) return false;
  try {
    return new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

function getAppIconPath() {
  const pngPath = path.join(__dirname, '..', 'build', 'icon.png');
  const icoPath = path.join(__dirname, '..', 'build', 'icon.ico');
  if (process.platform === 'win32' && fs.existsSync(icoPath)) return icoPath;
  if (fs.existsSync(pngPath)) return pngPath;
  return undefined;
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.hide();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function sendTimerCommand(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('timer:command', command);
  }
}

function ensureMiniWindow() {
  if (miniWindow && !miniWindow.isDestroyed()) {
    return miniWindow;
  }

  const width = 278;
  const height = 112;
  const workArea = screen.getPrimaryDisplay().workArea;
  const defaultX = Math.max(workArea.x + 12, workArea.x + workArea.width - width - 20);
  const defaultY = Math.max(workArea.y + 12, workArea.y + workArea.height - height - 20);

  miniWindow = new BrowserWindow({
    width,
    height,
    x: miniPosition ? miniPosition.x : defaultX,
    y: miniPosition ? miniPosition.y : defaultY,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'mini-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  miniWindow.setAlwaysOnTop(true, 'screen-saver');

  miniWindow.on('moved', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      const [x, y] = miniWindow.getPosition();
      miniPosition = { x, y };
    }
  });

  miniWindow.webContents.on('did-finish-load', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini-timer:state', lastTimerState);
    }
  });

  miniWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      miniWindow?.hide();
    }
  });

  miniWindow.on('closed', () => {
    miniWindow = null;
  });

  void miniWindow.loadFile(path.join(__dirname, 'mini-timer.html'));
  return miniWindow;
}

function showMiniWindow() {
  const win = ensureMiniWindow();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.send('mini-timer:state', lastTimerState);
  win.showInactive();
}

function enterBackgroundMiniMode() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isMinimized()) {
    mainWindow.minimize();
  }
  showMiniWindow();
}

function updateTrayUI() {
  if (!tray || tray.isDestroyed()) return;

  const tooltip = lastTimerState.alarmRinging
    ? '🔔 Hết giờ! • Phòng Học Nhỏ'
    : `Phòng Học Nhỏ • ${lastTimerState.timeText} (${lastTimerState.modeLabel})`;
  tray.setToolTip(tooltip);

  const menuTemplate = [
    {
      label: 'Mở Phòng Học Nhỏ',
      click: () => restoreMainWindow(),
    },
    {
      label:
        miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible()
          ? 'Ẩn đồng hồ nổi'
          : 'Hiện đồng hồ nổi',
      click: () => {
        if (miniWindow && !miniWindow.isDestroyed() && miniWindow.isVisible()) {
          miniWindow.hide();
        } else {
          showMiniWindow();
        }
        updateTrayUI();
      },
    },
    { type: 'separator' },
  ];

  if (lastTimerState.alarmRinging) {
    menuTemplate.push({
      label: '🔔 Tắt chuông báo',
      click: () => sendTimerCommand('stopAlarm'),
    });
  } else {
    menuTemplate.push({
      label: lastTimerState.status === 'running' ? 'Tạm dừng đồng hồ' : 'Bắt đầu / Tiếp tục',
      click: () => sendTimerCommand('togglePlay'),
    });
  }

  menuTemplate.push(
    {
      label: 'Đặt lại đồng hồ',
      click: () => sendTimerCommand('reset'),
    },
    { type: 'separator' },
    {
      label: 'Thoát hoàn toàn',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  );

  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate));
}

function createTray() {
  if (tray) return;
  const iconPath = getAppIconPath();
  if (!iconPath) return;

  let img = nativeImage.createFromPath(iconPath);
  if (img.isEmpty()) return;
  if (process.platform === 'win32') {
    img = img.resize({ width: 16, height: 16 });
  }

  tray = new Tray(img);
  tray.on('click', () => restoreMainWindow());
  updateTrayUI();
}

function registerIpc() {
  ipcMain.on('timer:state', (_event, state) => {
    if (!state || typeof state !== 'object') return;
    lastTimerState = state;

    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini-timer:state', lastTimerState);
    }

    const justStartedRinging = Boolean(state.alarmRinging) && !prevAlarmRinging;
    const justStoppedRinging = !state.alarmRinging && prevAlarmRinging;
    prevAlarmRinging = Boolean(state.alarmRinging);

    if (justStartedRinging) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        const isHiddenOrMinimized = !mainWindow.isVisible() || mainWindow.isMinimized();
        if (isHiddenOrMinimized) {
          showMiniWindow();
          mainWindow.flashFrame(true);
        } else if (!mainWindow.isFocused()) {
          mainWindow.flashFrame(true);
        }
      }
    } else if (justStoppedRinging) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.flashFrame(false);
      }
    }

    updateTrayUI();
  });

  ipcMain.on('window:enter-mini-mode', () => {
    enterBackgroundMiniMode();
    updateTrayUI();
  });

  ipcMain.on('settings:minimize-to-mini', (_event, enabled) => {
    minimizeToMiniTimer = Boolean(enabled);
  });

  ipcMain.on('mini-timer:action', (_event, action) => {
    if (action === 'openMain') {
      restoreMainWindow();
    } else if (action === 'hideMini') {
      if (miniWindow && !miniWindow.isDestroyed()) {
        miniWindow.hide();
      }
    } else if (action === 'stopAlarm' || action === 'togglePlay' || action === 'reset') {
      sendTimerCommand(action);
    }
    updateTrayUI();
  });
}

async function createWindow() {
  const startUrl = process.env.ELECTRON_START_URL;
  if (startUrl) {
    appOrigin = new URL(startUrl).origin;
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const started = await createStaticServer(distDir);
    staticServer = started.server;
    appOrigin = started.origin;
  }

  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    title: 'Phòng Học Nhỏ • 3107',
    width: 1320,
    height: 860,
    minWidth: 420,
    minHeight: 620,
    backgroundColor: '#161412',
    show: false,
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('minimize', () => {
    if (minimizeToMiniTimer && !isQuitting) {
      showMiniWindow();
      updateTrayUI();
    }
  });

  mainWindow.on('restore', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.hide();
    }
    updateTrayUI();
  });

  mainWindow.on('focus', () => {
    if (!lastTimerState.alarmRinging) {
      mainWindow?.flashFrame(false);
    }
  });

  mainWindow.on('close', () => {
    isQuitting = true;
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.destroy();
      miniWindow = null;
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url) && isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) {
        shell.openExternal(url);
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  createTray();
  ensureMiniWindow();
  await mainWindow.loadURL(startUrl || `${appOrigin}/`);
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    restoreMainWindow();
  });

  app.whenReady().then(() => {
    registerIpc();
    return createWindow();
  }).catch((err) => {
    console.error('Failed to start Phong Hoc Nho desktop app:', err);
    app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.destroy();
      miniWindow = null;
    }
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      restoreMainWindow();
    }
  });
}
