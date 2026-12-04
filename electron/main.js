import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  session,
  shell,
  systemPreferences,
} from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.ELECTRON_DEV === '1';
const DEV_SERVER_URL = process.env.ELECTRON_DEV_URL || 'http://localhost:3000';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let mainWindow = null;
let localStaticServer = null;
let trustedAppOrigin = null;

// Allow Web Audio alert tones and video playback without gesture stalls
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Single-instance lock prevents two app copies fighting over the same webcam
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

/**
 * Starts a local loopback HTTP server (127.0.0.1 on an ephemeral port) serving `dist/`.
 * Why 127.0.0.1 instead of file://?
 *  1. Chromium treats http://127.0.0.1 as a Secure Context so WebRTC Camera & Fullscreen API work natively.
 *  2. Root-relative assets (/mediapipe-wasm/*, /models/face_landmarker.task) resolve cleanly without CORS errors.
 */
function startStaticDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const normalizedRoot = path.resolve(distDir);

    const server = http.createServer((req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }

      const rawUrl = (req.url || '/').split('?')[0];
      let decodedPath = '/';
      try {
        decodedPath = decodeURIComponent(rawUrl);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
      const candidatePath = path.resolve(normalizedRoot, relativePath);

      // Strict path-traversal guard
      if (
        candidatePath !== normalizedRoot &&
        !candidatePath.startsWith(normalizedRoot + path.sep)
      ) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let filePath = candidatePath;
      const existsAsFile =
        fs.existsSync(filePath) && fs.statSync(filePath).isFile();

      if (!existsAsFile) {
        // SPA fallback only for extension-less navigation routes
        if (!path.extname(relativePath)) {
          filePath = path.join(normalizedRoot, 'index.html');
        } else {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const stat = fs.statSync(filePath);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Không thể khởi tạo cổng HTTP nội bộ cho ứng dụng.'));
        return;
      }
      resolve({
        server,
        url: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

/**
 * Request macOS OS-level TCC Camera permission before opening the camera UI.
 * On Windows/Linux, OS access is handled directly by Chromium permission callbacks.
 */
async function ensureOsCameraPermission() {
  if (process.platform !== 'darwin') return;

  const status = systemPreferences.getMediaAccessStatus('camera');
  if (status === 'granted') return;

  if (status === 'not-determined') {
    await systemPreferences.askForMediaAccess('camera');
    return;
  }

  if (status === 'denied' || status === 'restricted') {
    await dialog.showMessageBox({
      type: 'warning',
      title: 'Cần cấp quyền Camera trên macOS',
      message: 'Ứng dụng Giám Sát Thi Cử AI chưa được cấp quyền sử dụng Camera.',
      detail:
        'Vui lòng mở Cài đặt hệ thống (System Settings) → Quyền riêng tư & Bảo mật (Privacy & Security) → Camera → Bật công tắc cho "Giám Sát Thi Cử AI", sau đó khởi động lại ứng dụng.',
      buttons: ['Đã hiểu'],
    });
  }
}

/**
 * Configure Electron/Chromium permission handlers strictly for our local app origin
 * so WebRTC getUserMedia, enumerateDevices, and Fullscreen API work seamlessly.
 */
function configureSessionPermissions(appOrigin) {
  const allowedPermissions = new Set([
    'media',
    'fullscreen',
    'mediaKeySystem',
    'clipboard-sanitized-write',
  ]);

  const isTrustedOrigin = (originUrl) => {
    if (!originUrl) return false;
    try {
      return new URL(originUrl).origin === appOrigin;
    } catch {
      return false;
    }
  };

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) => {
      if (isTrustedOrigin(requestingOrigin) && allowedPermissions.has(permission)) {
        return true;
      }
      return false;
    },
  );

  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const origin = details?.requestingUrl || webContents.getURL();
      if (isTrustedOrigin(origin) && allowedPermissions.has(permission)) {
        callback(true);
        return;
      }
      callback(false);
    },
  );

  session.defaultSession.setDevicePermissionHandler((details) => {
    return isTrustedOrigin(details.origin);
  });
}

async function createMainWindow() {
  let targetUrl = DEV_SERVER_URL;

  if (!isDev) {
    const distDir = path.join(app.getAppPath(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexHtml)) {
      dialog.showErrorBox(
        'Thiếu bản biên dịch ứng dụng',
        'Không tìm thấy thư mục dist/index.html. Vui lòng chạy lệnh "npm run build" trước khi khởi chạy Electron.',
      );
      app.quit();
      return;
    }
    const started = await startStaticDistServer(distDir);
    localStaticServer = started.server;
    targetUrl = started.url;
  }

  trustedAppOrigin = new URL(targetUrl).origin;
  configureSessionPermissions(trustedAppOrigin);
  await ensureOsCameraPermission();

  const unpackedIconPath = path.join(
    app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'),
    'build',
    'icon.png',
  );
  const fallbackIconPath = path.join(app.getAppPath(), 'build', 'icon.png');
  const iconPath = fs.existsSync(unpackedIconPath)
    ? unpackedIconPath
    : fs.existsSync(fallbackIconPath)
      ? fallbackIconPath
      : undefined;

  mainWindow = new BrowserWindow({
    title: 'Giám Sát Thi Cử AI',
    width: 1366,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#042544',
    autoHideMenuBar: true,
    fullscreenable: true,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Critical for exam proctoring: keep AI & wall-clock monitoring active even if unfocused
      backgroundThrottling: false,
    },
  });

  // Hide default Electron menu bar on Windows/Linux for clean institutional desktop UX
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }

  // Open external links safely in OS default browser, block untrusted popups
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return {action: 'deny'};
  });

  // Prevent accidental navigation away from our local exam application
  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      if (new URL(url).origin !== trustedAppOrigin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(targetUrl);

  if (isDev && process.env.ELECTRON_OPEN_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({mode: 'detach'});
  }
}

app.whenReady().then(() => {
  void createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (localStaticServer) {
    try {
      localStaticServer.close();
    } catch {
      // Ignore close error on exit
    }
    localStaticServer = null;
  }
});
