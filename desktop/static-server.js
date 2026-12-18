/**
 * Lightweight local HTTP static server for serving the existing web/ frontend
 * inside Electron over http://127.0.0.1:<port>.
 *
 * Serving over localhost HTTP ensures:
 * - YouTube IFrame Player API receives a valid HTTP origin (avoiding file:// restrictions)
 * - ES modules and localStorage work identically to web
 * - Preferred ports (4173, 5173, 8080) match the live Cloudflare Worker's ALLOWED_ORIGINS
 */

'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PREFERRED_PORTS = [4173, 5173, 8080, 0];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

/**
 * Resolves the web/ directory in both development and packaged Electron builds.
 *
 * @param {{ isPackaged?: boolean, resourcesPath?: string, baseDir?: string }} [opts]
 * @returns {string}
 */
function resolveWebDir(opts = {}) {
  const isPackaged = Boolean(opts.isPackaged);
  const resourcesPath = opts.resourcesPath || process.resourcesPath || '';
  const baseDir = opts.baseDir || __dirname;

  if (isPackaged && resourcesPath) {
    const packagedWeb = path.join(resourcesPath, 'web');
    if (fs.existsSync(packagedWeb)) {
      return packagedWeb;
    }
  }
  return path.resolve(baseDir, '..', 'web');
}

/**
 * Safely resolves a URL pathname inside rootDir, preventing path traversal.
 *
 * @param {string} rootDir
 * @param {string} requestUrl
 * @returns {string|null}
 */
function resolveSafeFilePath(rootDir, requestUrl) {
  const raw = String(requestUrl || '/');
  let rawPath = raw.split('?')[0].split('#')[0];
  try {
    rawPath = decodeURIComponent(rawPath);
  } catch {
    return null;
  }

  if (rawPath.includes('\0') || rawPath.split(/[\\/]/).includes('..')) {
    return null;
  }

  let pathname = '/';
  try {
    const parsed = new URL(raw, 'http://127.0.0.1');
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }

  const normalizedRoot = path.resolve(rootDir);
  const candidate = path.resolve(normalizedRoot, '.' + pathname);

  if (candidate !== normalizedRoot && !candidate.startsWith(normalizedRoot + path.sep)) {
    return null;
  }

  return candidate;
}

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

/**
 * Starts the local HTTP server for webDir.
 *
 * @param {string} webDir
 * @param {number[]} [ports]
 * @returns {Promise<{ server: http.Server, port: number, origin: string, close: () => Promise<void> }>}
 */
async function startStaticServer(webDir, ports = PREFERRED_PORTS) {
  const rootDir = path.resolve(webDir);

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const filePath = resolveSafeFilePath(rootDir, req.url);
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (statErr, stats) => {
      let targetPath = filePath;
      if (!statErr && stats.isDirectory()) {
        targetPath = path.join(filePath, 'index.html');
      }

      fs.readFile(targetPath, (readErr, data) => {
        if (readErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }

        const ext = path.extname(targetPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache'
        });

        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.end(data);
        }
      });
    });
  });

  let boundPort = null;
  let lastError = null;

  for (const port of ports) {
    try {
      boundPort = await listenOnPort(server, port);
      break;
    } catch (err) {
      lastError = err;
      if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
        continue;
      }
      throw err;
    }
  }

  if (boundPort === null) {
    throw lastError || new Error('Failed to bind local HTTP server.');
  }

  const origin = `http://127.0.0.1:${boundPort}`;

  return {
    server,
    port: boundPort,
    origin,
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
      });
    }
  };
}

module.exports = {
  PREFERRED_PORTS,
  MIME_TYPES,
  resolveWebDir,
  resolveSafeFilePath,
  startStaticServer
};
