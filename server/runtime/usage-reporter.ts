import type { PortableBindings } from './sql-database.js';

const SKIPPED_WORKSPACES = new Set(['', 'legacy', 'cybersma-demo', 'cybersma-status']);
const PRODUCT_CODE = 'it-asset';
const DEFAULT_MAX_REQUESTS = 10;
const DEFAULT_MAX_D1_WRITES = 20;
const DEFAULT_MAX_AGE_MS = 60_000;
const INGEST_TIMEOUT_MS = 3_000;

export interface UsageDelta {
  requests?: number;
  cpuMs?: number;
  d1ReadRows?: number;
  d1WriteRows?: number;
  storageBytesDelta?: number;
}

interface BufferedUsage {
  requests: number;
  cpuMs: number;
  d1ReadRows: number;
  d1WriteRows: number;
  storageBytesDelta: number;
  firstAtMs: number;
}

export interface UsageIngestConfig {
  url: string;
  token: string;
}

export function isTrackableWorkspaceId(workspaceId?: string | null): workspaceId is string {
  if (!workspaceId) return false;
  return !SKIPPED_WORKSPACES.has(workspaceId.trim().toLowerCase());
}

export function resolveUsageIngestConfig(bindings: PortableBindings): UsageIngestConfig | null {
  const token = (
    bindings.PORTAL_USAGE_INGEST_TOKEN
    || bindings.PORTAL_SERVICE_TOKEN
    || bindings.PLATFORM_SSO_SERVICE_TOKEN
    || ''
  ).trim();
  if (!token) return null;

  const explicitUrl = (bindings.PLATFORM_USAGE_INGEST_URL || '').trim();
  if (explicitUrl) {
    try {
      return { url: new URL(explicitUrl).toString(), token };
    } catch {
      return null;
    }
  }

  const verifyUrl = (bindings.PLATFORM_SSO_VERIFY_URL || '').trim();
  if (!verifyUrl) return null;
  try {
    return { url: new URL('/api/internal/usage/ingest', verifyUrl).toString(), token };
  } catch {
    return null;
  }
}

export function resolveUsageStatusUrl(config: UsageIngestConfig): string {
  const parsed = new URL(config.url);
  parsed.pathname = '/api/internal/usage/status';
  parsed.search = '';
  return parsed.toString();
}

export class WorkspaceUsageBuffer {
  private readonly pending = new Map<string, BufferedUsage>();
  private readonly blockedUntil = new Map<string, number>();
  private readonly unlimitedCache = new Map<string, { value: boolean; expiresAt: number }>();
  private readonly maxRequests: number;
  private readonly maxD1WriteRows: number;
  private readonly maxAgeMs: number;

  constructor(options?: { maxRequests?: number; maxD1WriteRows?: number; maxAgeMs?: number }) {
    this.maxRequests = options?.maxRequests ?? DEFAULT_MAX_REQUESTS;
    this.maxD1WriteRows = options?.maxD1WriteRows ?? DEFAULT_MAX_D1_WRITES;
    this.maxAgeMs = options?.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  }

  isBlocked(workspaceId?: string | null, nowMs = Date.now()): boolean {
    if (!isTrackableWorkspaceId(workspaceId)) return false;
    const key = workspaceId.trim();
    const until = this.blockedUntil.get(key);
    if (!until) return false;
    if (nowMs >= until) {
      this.blockedUntil.delete(key);
      return false;
    }
    return true;
  }

  setBlocked(workspaceId: string | undefined | null, blocked: boolean, ttlMs = 60_000, nowMs = Date.now()): void {
    if (!isTrackableWorkspaceId(workspaceId)) return;
    const key = workspaceId.trim();
    if (blocked) {
      this.blockedUntil.set(key, nowMs + Math.max(1_000, ttlMs));
    } else {
      this.blockedUntil.delete(key);
    }
  }

  getUnlimited(workspaceId?: string | null, nowMs = Date.now()): boolean | null {
    if (!isTrackableWorkspaceId(workspaceId)) return null;
    const entry = this.unlimitedCache.get(workspaceId.trim());
    if (!entry) return null;
    if (nowMs >= entry.expiresAt) {
      this.unlimitedCache.delete(workspaceId.trim());
      return null;
    }
    return entry.value;
  }

  setUnlimited(workspaceId: string | undefined | null, value: boolean, ttlMs = 60_000, nowMs = Date.now()): void {
    if (!isTrackableWorkspaceId(workspaceId)) return;
    this.unlimitedCache.set(workspaceId.trim(), {
      value: Boolean(value),
      expiresAt: nowMs + Math.max(1_000, ttlMs)
    });
  }

  record(workspaceId: string | undefined | null, delta: UsageDelta, nowMs = Date.now()): void {
    if (!isTrackableWorkspaceId(workspaceId)) return;
    const key = workspaceId.trim();
    const existing = this.pending.get(key) ?? {
      requests: 0,
      cpuMs: 0,
      d1ReadRows: 0,
      d1WriteRows: 0,
      storageBytesDelta: 0,
      firstAtMs: nowMs
    };
    existing.requests += Math.max(0, Math.floor(delta.requests ?? 0));
    existing.cpuMs += Math.max(0, Math.floor(delta.cpuMs ?? 0));
    existing.d1ReadRows += Math.max(0, Math.floor(delta.d1ReadRows ?? 0));
    existing.d1WriteRows += Math.max(0, Math.floor(delta.d1WriteRows ?? 0));
    existing.storageBytesDelta += Math.max(0, Math.floor(delta.storageBytesDelta ?? 0));
    this.pending.set(key, existing);
  }

  shouldFlushEntry(entry: BufferedUsage, nowMs = Date.now()): boolean {
    return (
      entry.requests >= this.maxRequests
      || entry.d1WriteRows >= this.maxD1WriteRows
      || nowMs - entry.firstAtMs >= this.maxAgeMs
    );
  }

  async maybeFlush(
    bindings: PortableBindings,
    fetchImpl: typeof fetch = fetch,
    nowMs = Date.now()
  ): Promise<number> {
    const config = resolveUsageIngestConfig(bindings);
    if (!config || this.pending.size === 0) return 0;

    const toSend: Array<[string, BufferedUsage]> = [];
    for (const [workspaceId, entry] of this.pending.entries()) {
      if (this.shouldFlushEntry(entry, nowMs)) {
        toSend.push([workspaceId, entry]);
        this.pending.delete(workspaceId);
      }
    }
    return this.sendBatch(config, toSend, fetchImpl);
  }

  async flushAll(bindings: PortableBindings, fetchImpl: typeof fetch = fetch): Promise<number> {
    const config = resolveUsageIngestConfig(bindings);
    if (!config || this.pending.size === 0) return 0;

    const toSend = [...this.pending.entries()];
    this.pending.clear();
    return this.sendBatch(config, toSend, fetchImpl);
  }

  pendingCount(workspaceId?: string): number {
    if (workspaceId) return this.pending.get(workspaceId)?.requests ?? 0;
    let total = 0;
    for (const entry of this.pending.values()) total += entry.requests;
    return total;
  }

  private async sendBatch(
    config: UsageIngestConfig,
    entries: Array<[string, BufferedUsage]>,
    fetchImpl: typeof fetch
  ): Promise<number> {
    if (entries.length === 0) return 0;
    let flushed = 0;
    await Promise.all(entries.map(async ([workspaceId, entry]) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), INGEST_TIMEOUT_MS);
      try {
        const response = await fetchImpl(config.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Portal-Service-Token': config.token
          },
          body: JSON.stringify({
            workspaceId,
            productCode: PRODUCT_CODE,
            requests: entry.requests,
            cpuMs: entry.cpuMs,
            d1ReadRows: entry.d1ReadRows,
            d1WriteRows: entry.d1WriteRows,
            ...(entry.storageBytesDelta > 0 ? { storageBytesDelta: entry.storageBytesDelta } : {})
          }),
          signal: controller.signal
        });
        if (response.ok) {
          flushed += 1;
          const body = await response.json?.().catch(() => null) as { guardrail?: { allowed?: boolean } } | null;
          if (body?.guardrail?.allowed === false) {
            this.setBlocked(workspaceId, true);
          } else if (body?.guardrail?.allowed === true) {
            this.setBlocked(workspaceId, false);
          }
        }
      } catch {
        // Never fail user requests because the Portal ingest endpoint is unreachable.
      } finally {
        clearTimeout(timeout);
      }
    }));
    return flushed;
  }
}

export const sharedItAssetUsageBuffer = new WorkspaceUsageBuffer();

export async function isWorkspaceUnlimitedSaasLimits(
  bindings: PortableBindings,
  workspaceId: string | undefined | null,
  fetchImpl: typeof fetch = fetch,
  nowMs = Date.now()
): Promise<boolean> {
  if (!isTrackableWorkspaceId(workspaceId)) return false;
  const cached = sharedItAssetUsageBuffer.getUnlimited(workspaceId, nowMs);
  if (cached !== null) return cached;

  const config = resolveUsageIngestConfig(bindings);
  if (!config) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INGEST_TIMEOUT_MS);
  try {
    const statusUrl = new URL(resolveUsageStatusUrl(config));
    statusUrl.searchParams.set('workspaceId', workspaceId.trim());
    statusUrl.searchParams.set('productCode', PRODUCT_CODE);
    const response = await fetchImpl(statusUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Portal-Service-Token': config.token
      },
      signal: controller.signal
    });
    if (!response.ok) return false;
    const body = await response.json?.().catch(() => null) as { unlimitedSaasLimits?: boolean } | null;
    const value = Boolean(body?.unlimitedSaasLimits);
    sharedItAssetUsageBuffer.setUnlimited(workspaceId, value, 60_000, nowMs);
    return value;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
