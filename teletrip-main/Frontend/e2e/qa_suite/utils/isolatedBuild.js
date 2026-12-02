import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const FRONTEND_ROOT = path.resolve(__dirname, '../../..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/**
 * Runs `vite build --outDir <tmpDir>` inside os.tmpdir() with sandboxed env vars.
 * Never mutates Frontend/dist/.
 */
export async function buildIsolatedDist() {
  const suffix = crypto.randomBytes(6).toString('hex');
  const outDir = path.join(os.tmpdir(), `telitrip-qa-dist-${suffix}`);
  fs.mkdirSync(outDir, { recursive: true });

  const viteBin = path.join(FRONTEND_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [viteBin, 'build', '--outDir', outDir],
      {
        cwd: FRONTEND_ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          VITE_BASE_URL: 'http://127.0.0.1:3000',
          VITE_API_BASE_URL: 'http://127.0.0.1:3000/api',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`vite build exited with code ${code}\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`));
      }
    });
  });

  return {
    outDir,
    cleanup: () => {
      fs.rmSync(outDir, { recursive: true, force: true });
    },
  };
}

/**
 * Serves an isolated dist directory on 127.0.0.1:0 (OS-assigned free port)
 * with SPA fallback to index.html for client-side routes.
 */
export async function startEphemeralPreviewServer(distDir) {
  const resolvedRoot = path.resolve(distDir);

  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    const safeRel = decodeURIComponent(rawUrl).replace(/^\/+/, '');
    let targetPath = path.resolve(resolvedRoot, safeRel || 'index.html');

    // Prevent path traversal outside distDir
    if (!targetPath.startsWith(resolvedRoot)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
      targetPath = path.join(targetPath, 'index.html');
    }

    // For missing non-asset routes (SPA client routes), fall back to index.html.
    // Keep missing explicit static files (like /sitemap.xml or /robots.txt) returning 404!
    const ext = path.extname(rawUrl).toLowerCase();
    if (!fs.existsSync(targetPath)) {
      if (ext && ext !== '.html') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      targetPath = path.join(resolvedRoot, 'index.html');
    }

    const fileExt = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[fileExt] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(targetPath).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    port: addr.port,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}
