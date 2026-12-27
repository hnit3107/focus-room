const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  protocol,
  screen,
  session,
  shell,
} = require('electron');

const APP_SCHEME = 'app';
const APP_HOST = 'phonghocnho';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const YOUTUBE_REFERER = 'https://phong-hoc-nho-3107.vercel.app/';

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

// Register fixed custom scheme BEFORE app.whenReady() so localStorage,
// IndexedDB, Web Audio, and fetch stay anchored to `app://phonghocnho`
// regardless of any open TCP ports on the user's machine.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow = null;
let miniWindow = null;
let tray = null;
let appOrigin = APP_ORIGIN;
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
// Keep Chromium V8 heap and disk cache lean for desktop study usage
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');
app.commandLine.appendSwitch('disk-cache-size', String(20 * 1024 * 1024));

function registerAppProtocol(distDir) {
  const resolvedRoot = path.resolve(distDir);
  const indexHtmlPath = path.join(resolvedRoot, 'index.html');

  protocol.handle(APP_SCHEME, async (request) => {
    let reqPathname = '/';
    try {
      const parsed = new URL(request.url);
      reqPathname = decodeURIComponent(parsed.pathname);
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    const relativeTarget = reqPathname === '/' ? 'index.html' : reqPathname.replace(/^\/+/, '');
    let candidatePath = path.resolve(resolvedRoot, relativeTarget);

    // Block path traversal outside dist/
    if (candidatePath !== resolvedRoot && !candidatePath.startsWith(resolvedRoot + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }

    try {
      const stats = await fs.promises.stat(candidatePath);
      if (!stats.isFile()) {
        candidatePath = indexHtmlPath;
      }
    } catch {
      if (!path.extname(candidatePath)) {
        candidatePath = indexHtmlPath;
      } else {
        return new Response('Not Found', { status: 404 });
      }
    }

    try {
      const data = await fs.promises.readFile(candidatePath);
      const ext = path.extname(candidatePath).toLowerCase();
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function configureYoutubeReferer() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://www.youtube.com/*',
        'https://youtube.com/*',
        'https://www.youtube-nocookie.com/*',
        'https://youtube-nocookie.com/*',
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      const ref = headers.Referer || headers.referer || '';
      if (!ref || ref.startsWith(`${APP_SCHEME}:`)) {
        headers.Referer = YOUTUBE_REFERER;
      }
      callback({ requestHeaders: headers });
    },
  );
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

function destroyMiniWindow() {
  if (!miniWindow) return;
  const win = miniWindow;
  miniWindow = null;
  if (!win.isDestroyed()) {
    try {
      const [x, y] = win.getPosition();
      miniPosition = { x, y };
    } catch {
      // Ignore position read errors during teardown
    }
    win.destroy();
  }
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  destroyMiniWindow();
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
    if (miniWindow && !miniWindow.isDestroyed() && !miniWindow.webContents.isDestroyed()) {
      miniWindow.webContents.send('mini-timer:state', lastTimerState);
    }
  });

  miniWindow.on('close', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      try {
        const [x, y] = miniWindow.getPosition();
        miniPosition = { x, y };
      } catch {
        // Ignore
      }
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
  if (!win.webContents.isDestroyed() && !win.webContents.isLoading()) {
    win.webContents.send('mini-timer:state', lastTimerState);
  }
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
          destroyMiniWindow();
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

    if (
      miniWindow &&
      !miniWindow.isDestroyed() &&
      !miniWindow.webContents.isDestroyed() &&
      !miniWindow.webContents.isLoading()
    ) {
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
      destroyMiniWindow();
    } else if (action === 'stopAlarm' || action === 'togglePlay' || action === 'reset') {
      sendTimerCommand(action);
    }
    updateTrayUI();
  });

  ipcMain.handle('youtube:control', async (_event, payload) => {
    if (!mainWindow || mainWindow.isDestroyed() || !payload || typeof payload !== 'object') {
      return { ok: false, playerState: -1, errorCode: null };
    }

    const rawAction = payload.action;
    const action =
      rawAction === 'volume' ||
      rawAction === 'play' ||
      rawAction === 'pause' ||
      rawAction === 'state'
        ? rawAction
        : null;
    if (!action) {
      return { ok: false, playerState: -1, errorCode: null };
    }

    const safeVol = Math.max(0, Math.min(100, Math.round(Number(payload.volume) || 0)));
    const safeMuted = Boolean(payload.muted);

    const mainFrame = mainWindow.webContents.mainFrame;
    const frames = mainFrame.framesInSubtree || mainFrame.frames || [];
    const ytFrame = frames.find(
      (f) =>
        typeof f.url === 'string' &&
        (f.url.startsWith('https://www.youtube.com/embed/') ||
          f.url.startsWith('https://www.youtube-nocookie.com/embed/')),
    );

    if (!ytFrame) {
      return { ok: false, playerState: -1, errorCode: null };
    }

    const script = `(() => {
      try {
        const action = ${JSON.stringify(action)};
        const vol = ${safeVol};
        const muted = ${safeMuted};
        const player = document.getElementById('movie_player');
        const videos = document.querySelectorAll('video');
        if (action === 'volume' || action === 'play') {
          if (player) {
            if (typeof player.setVolume === 'function') player.setVolume(vol);
            if (muted) {
              if (typeof player.mute === 'function') player.mute();
            } else {
              if (typeof player.unMute === 'function') player.unMute();
            }
          }
          for (const v of videos) {
            v.volume = vol / 100;
            v.muted = muted;
          }
        }
        if (action === 'play') {
          if (player && typeof player.playVideo === 'function') player.playVideo();
          for (const v of videos) {
            if (v.paused) v.play().catch(() => {});
          }
        } else if (action === 'pause') {
          if (player && typeof player.pauseVideo === 'function') player.pauseVideo();
          for (const v of videos) {
            if (!v.paused) v.pause();
          }
        }
        let playerState = -1;
        if (player && typeof player.getPlayerState === 'function') {
          playerState = Number(player.getPlayerState());
        } else if (videos.length > 0) {
          const v0 = videos[0];
          if (v0.ended) playerState = 0;
          else if (!v0.paused) playerState = 1;
          else playerState = 2;
        }
        let errorCode = null;
        const errEl = document.querySelector('.ytp-error-content-wrap');
        if (errEl && errEl.offsetParent !== null) {
          errorCode = 150;
        }
        return { ok: true, playerState, errorCode };
      } catch {
        return { ok: false, playerState: -1, errorCode: null };
      }
    })()`;

    try {
      const result = await ytFrame.executeJavaScript(script, true);
      if (result && typeof result === 'object') {
        return {
          ok: Boolean(result.ok),
          playerState: typeof result.playerState === 'number' ? result.playerState : -1,
          errorCode: typeof result.errorCode === 'number' ? result.errorCode : null,
        };
      }
      return { ok: false, playerState: -1, errorCode: null };
    } catch {
      return { ok: false, playerState: -1, errorCode: null };
    }
  });
}

async function createWindow() {
  const startUrl = process.env.ELECTRON_START_URL;
  appOrigin = startUrl ? new URL(startUrl).origin : APP_ORIGIN;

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
    destroyMiniWindow();
    updateTrayUI();
  });

  mainWindow.on('focus', () => {
    if (!lastTimerState.alarmRinging) {
      mainWindow?.flashFrame(false);
    }
  });

  mainWindow.on('close', () => {
    isQuitting = true;
    destroyMiniWindow();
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
  await mainWindow.loadURL(startUrl || `${APP_ORIGIN}/`);
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    restoreMainWindow();
  });

  app.whenReady()
    .then(() => {
      registerAppProtocol(path.join(__dirname, '..', 'dist'));
      configureYoutubeReferer();
      registerIpc();
      return createWindow();
    })
    .catch((err) => {
      console.error('Failed to start Phong Hoc Nho desktop app:', err);
      app.quit();
    });

  app.on('before-quit', () => {
    isQuitting = true;
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
    destroyMiniWindow();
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
