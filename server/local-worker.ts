import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { serve } from '@hono/node-server';
import { createPortableApp } from './runtime/portable-app.js';
import { LocalSqliteDatabase } from './runtime/sqlite-database.js';
import { applyLocalSqliteMigrations } from './runtime/local-sqlite-migrations.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const dbPath = path.resolve(process.cwd(), process.env.SQLITE_DB_PATH || './data/it-asset.sqlite');
const migrationsDir = path.resolve(process.cwd(), process.env.MIGRATIONS_DIR || './migrations');
const distDir = path.resolve(process.cwd(), process.env.WEB_DIST_DIR || './dist');
const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 3000);
const authMode = process.env.AUTH_MODE === 'sso' ? 'sso' : 'local';

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const sqlite = new Database(dbPath);
const migrationResult = applyLocalSqliteMigrations(sqlite, migrationsDir);
console.log(
  `[it-asset-local] SQLite ready at ${dbPath} (applied: ${migrationResult.applied.length}, skipped: ${migrationResult.skipped})`,
);

const app = createPortableApp(() => new LocalSqliteDatabase(sqlite), {
  AUTH_MODE: authMode,
  STORAGE_MODE: 'sqlite',
  PORTABLE_INITIAL_ADMIN_USERNAME: process.env.PORTABLE_INITIAL_ADMIN_USERNAME,
  PORTABLE_INITIAL_ADMIN_PASSWORD: process.env.PORTABLE_INITIAL_ADMIN_PASSWORD,
  EXTERNAL_API_KEY: process.env.EXTERNAL_API_KEY,
  CREDENTIALS_ENCRYPTION_KEY: process.env.CREDENTIALS_ENCRYPTION_KEY,
  MAIL_CREDENTIALS_KEY: process.env.MAIL_CREDENTIALS_KEY,
});

// Serve built React SPA assets from ./dist for non-API routes.
if (fs.existsSync(distDir)) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  app.get('*', context => {
    const reqPath = context.req.path;
    if (reqPath.startsWith('/api/')) {
      return context.json({ error: 'Not found' }, 404);
    }
    const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    const candidate = safeRel ? path.resolve(distDir, safeRel) : indexHtmlPath;
    if (candidate.startsWith(distDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutable = reqPath.startsWith('/assets/');
      const body = fs.readFileSync(candidate);
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': contentType,
          'cache-control': isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
        },
      });
    }
    if (fs.existsSync(indexHtmlPath)) {
      return new Response(fs.readFileSync(indexHtmlPath), {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-cache',
        },
      });
    }
    return context.text('Web assets not built. Run npm run build:web.', 503);
  });
}

const server = serve(
  {
    fetch: app.fetch,
    hostname: host,
    port,
  },
  info => {
    console.log(`[it-asset-local] Listening on http://${info.address}:${info.port} (AUTH_MODE=${authMode})`);
  },
);

const shutdown = (signal: string) => {
  console.log(`[it-asset-local] Received ${signal}, shutting down...`);
  server.close(() => {
    try {
      sqlite.close();
    } catch {
      // Ignore close error on exit
    }
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
