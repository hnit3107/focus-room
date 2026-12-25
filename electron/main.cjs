const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, shell } = require('electron');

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
let staticServer = null;
let appOrigin = null;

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

  await mainWindow.loadURL(startUrl || `${appOrigin}/`);
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(createWindow).catch((err) => {
    console.error('Failed to start Phong Hoc Nho desktop app:', err);
    app.quit();
  });

  app.on('before-quit', () => {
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
    }
  });
}
