import { createPortableApp } from './server/runtime/portable-app.js';
import { D1SqlDatabase } from './server/runtime/d1-database.js';
import { runScheduledWorkspaceBackups } from './server/runtime/workspace-backup-repository.js';
import type { PortableBindings } from './server/runtime/sql-database.js';

const app = createPortableApp(bindings => {
  if (!bindings.DB) throw new Error('D1 database binding DB is not configured');
  return new D1SqlDatabase(bindings.DB);
});

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: unknown,
    env: PortableBindings,
    ctx: { waitUntil: (promise: Promise<unknown>) => void }
  ) {
    if (!env.DB) return;
    const database = new D1SqlDatabase(env.DB);
    const task = runScheduledWorkspaceBackups(database, env, { maxWorkspaces: 3 })
      .then(result => {
        console.log('[it-asset] scheduled backup complete', result);
      })
      .catch(error => {
        console.error('[it-asset] scheduled backup failed', error instanceof Error ? error.message : error);
      });
    ctx.waitUntil(task);
  }
};
