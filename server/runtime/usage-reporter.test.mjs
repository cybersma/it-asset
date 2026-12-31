import test from 'node:test';
import assert from 'node:assert/strict';

import { D1SqlDatabase } from './d1-database.ts';
import {
  WorkspaceUsageBuffer,
  isWorkspaceUnlimitedSaasLimits,
  resolveUsageIngestConfig,
  resolveUsageStatusUrl,
  sharedItAssetUsageBuffer
} from './usage-reporter.ts';
import { resolveWorkspaceQuotas } from './workspace-quota.ts';

test('resolveUsageIngestConfig derives ingest URL from PLATFORM_SSO_VERIFY_URL and honors explicit override', () => {
  assert.equal(resolveUsageIngestConfig({}), null);
  assert.equal(resolveUsageIngestConfig({ PLATFORM_SSO_VERIFY_URL: 'https://cybersma.site/api/internal/it-asset/sso/verify' }), null);

  const derived = resolveUsageIngestConfig({
    PLATFORM_SSO_VERIFY_URL: 'https://cybersma.site/api/internal/it-asset/sso/verify',
    PORTAL_SERVICE_TOKEN: 'tok-123'
  });
  assert.deepEqual(derived, {
    url: 'https://cybersma.site/api/internal/usage/ingest',
    token: 'tok-123'
  });

  const explicit = resolveUsageIngestConfig({
    PLATFORM_USAGE_INGEST_URL: 'https://custom.example/ingest',
    PORTAL_USAGE_INGEST_TOKEN: 'tok-override',
    PORTAL_SERVICE_TOKEN: 'tok-123'
  });
  assert.deepEqual(explicit, {
    url: 'https://custom.example/ingest',
    token: 'tok-override'
  });
});

test('WorkspaceUsageBuffer batches requests, skips legacy, flushes at threshold, and swallows errors', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return { ok: true };
  };
  const bindings = {
    PLATFORM_SSO_VERIFY_URL: 'https://cybersma.site/api/internal/it-asset/sso/verify',
    PORTAL_SERVICE_TOKEN: 'svc-tok'
  };

  const buffer = new WorkspaceUsageBuffer({ maxRequests: 3, maxD1WriteRows: 20, maxAgeMs: 60_000 });
  buffer.record('legacy', { requests: 5, d1WriteRows: 10 });
  assert.equal(buffer.pendingCount(), 0);

  buffer.record('ws_1', { requests: 1, cpuMs: 12, d1ReadRows: 4, d1WriteRows: 1 }, 1000);
  buffer.record('ws_1', { requests: 1, cpuMs: 8, d1ReadRows: 2, d1WriteRows: 2 }, 1005);
  assert.equal(await buffer.maybeFlush(bindings, mockFetch, 2000), 0);
  assert.equal(calls.length, 0);

  buffer.record('ws_1', { requests: 1, cpuMs: 5, d1ReadRows: 1, d1WriteRows: 0 }, 2010);
  assert.equal(await buffer.maybeFlush(bindings, mockFetch, 2020), 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://cybersma.site/api/internal/usage/ingest');
  assert.equal(calls[0].headers['X-Portal-Service-Token'], 'svc-tok');
  assert.deepEqual(calls[0].body, {
    workspaceId: 'ws_1',
    productCode: 'it-asset',
    requests: 3,
    cpuMs: 25,
    d1ReadRows: 7,
    d1WriteRows: 3
  });

  // Errors are swallowed safely.
  buffer.record('ws_2', { requests: 3 }, 3000);
  const failingFetch = async () => {
    throw new Error('network down');
  };
  assert.equal(await buffer.maybeFlush(bindings, failingFetch, 3001), 0);
});

test('D1SqlDatabase emits read/write row counts to metrics listener', async () => {
  const events = [];
  const fakeD1 = {
    prepare() {
      return {
        bind() { return this; },
        async first() { return { id: 1 }; },
        async all() { return { results: [{ id: 1 }, { id: 2 }], meta: { rows_read: 5, rows_written: 0 } }; },
        async run() { return { meta: { changes: 1, last_row_id: 9, rows_read: 1, rows_written: 3 } }; }
      };
    },
    async batch(statements) {
      return statements.map(() => ({ meta: { changes: 1, last_row_id: 1, rows_read: 2, rows_written: 4 } }));
    }
  };

  const db = new D1SqlDatabase(fakeD1);
  db.setMetricsListener(m => events.push(m));

  await db.first('SELECT 1');
  await db.all('SELECT * FROM assets');
  await db.run('UPDATE assets SET name = ?', ['x']);
  await db.batch([{ sql: 'INSERT INTO a VALUES (1)' }, { sql: 'INSERT INTO a VALUES (2)' }]);

  assert.deepEqual(events, [
    { d1ReadRows: 1, d1WriteRows: 0 },
    { d1ReadRows: 5, d1WriteRows: 0 },
    { d1ReadRows: 1, d1WriteRows: 3 },
    { d1ReadRows: 4, d1WriteRows: 8 }
  ]);
});

test('WorkspaceUsageBuffer caches blocked state from guardrail response and clears after TTL or recovery', async () => {
  const bindings = {
    PLATFORM_SSO_VERIFY_URL: 'https://cybersma.site/api/internal/it-asset/sso/verify',
    PORTAL_SERVICE_TOKEN: 'svc-tok'
  };
  const buffer = new WorkspaceUsageBuffer({ maxRequests: 1, maxD1WriteRows: 20, maxAgeMs: 60_000 });

  buffer.record('ws_cap', { requests: 1 }, 1000);
  await buffer.maybeFlush(
    bindings,
    async () => ({ ok: true, async json() { return { guardrail: { allowed: false } }; } }),
    1000
  );
  assert.equal(buffer.isBlocked('ws_cap', Date.now()), true);
  assert.equal(buffer.isBlocked('ws_cap', Date.now() + 61_000), false);

  // Recovery clears block immediately.
  buffer.setBlocked('ws_cap', true, 60_000, Date.now());
  buffer.record('ws_cap', { requests: 1 }, Date.now());
  await buffer.maybeFlush(
    bindings,
    async () => ({ ok: true, async json() { return { guardrail: { allowed: true } }; } }),
    Date.now()
  );
  assert.equal(buffer.isBlocked('ws_cap', Date.now()), false);
});

test('isWorkspaceUnlimitedSaasLimits reads workspace flag from /api/internal/usage/status and unlocks quotas', async () => {
  const zeroLimits = resolveWorkspaceQuotas({ QUOTA_MAX_USERS: '200', QUOTA_MAX_ASSETS: '50' }, { unlimited: true });
  assert.deepEqual(zeroLimits, { maxAssets: 0, maxUsers: 0, maxLicenses: 0, maxTickets: 0, maxImportRows: 0 });

  const bindings = {
    PLATFORM_SSO_VERIFY_URL: 'https://cybersma.org/api/internal/it-asset/sso/verify',
    PORTAL_SERVICE_TOKEN: 'svc-tok'
  };
  const cfg = resolveUsageIngestConfig(bindings);
  assert.equal(resolveUsageStatusUrl(cfg), 'https://cybersma.org/api/internal/usage/status');

  let calls = 0;
  const mockFetch = async url => {
    calls += 1;
    const wsId = new URL(String(url)).searchParams.get('workspaceId');
    return { ok: true, async json() { return { unlimitedSaasLimits: wsId === 'ws_it_vip_test' }; } };
  };
  assert.equal(await isWorkspaceUnlimitedSaasLimits(bindings, 'ws_it_vip_test', mockFetch, 5000), true);
  assert.equal(await isWorkspaceUnlimitedSaasLimits(bindings, 'ws_it_vip_test', mockFetch, 10_000), true);
  assert.equal(await isWorkspaceUnlimitedSaasLimits(bindings, 'ws_it_std_test', mockFetch, 5000), false);
  assert.equal(calls, 2);
});
