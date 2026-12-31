import { InventoryRepository } from './inventory-repository.js';
import { MailingRepository } from './mailing-repository.js';
import { TicketRepository } from './ticket-repository.js';
import type { SqlDatabase } from './sql-database.js';
import { getWorkspaceQuotaUsage, resolveWorkspaceQuotas } from './workspace-quota.js';
import type { PortableBindings } from './sql-database.js';

export interface PortableMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const PORTABLE_MCP_TOOLS: readonly PortableMcpTool[] = [
  {
    name: 'get_workspace_overview',
    description: 'Get workspace asset, user, license, ticket counts and quota usage.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'search_laptops',
    description: 'Search laptops in the current workspace by serial, model, employee, or status.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        status: { type: 'string' }
      }
    }
  },
  {
    name: 'search_users',
    description: 'Search employees in the current workspace by name, email, employee ID, or department.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        status: { type: 'string' }
      }
    }
  },
  {
    name: 'list_tickets',
    description: 'List active IT tickets in the current workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' }
      }
    }
  },
  {
    name: 'list_mailing_lists',
    description: 'List mailing lists in the current workspace with member counts.',
    inputSchema: { type: 'object', properties: {} }
  }
];

export async function executePortableMcpTool(
  database: SqlDatabase,
  workspaceId: string,
  bindings: PortableBindings,
  name: string,
  args: Record<string, unknown> = {}
): Promise<unknown> {
  const inventory = new InventoryRepository(database, workspaceId);
  const tickets = new TicketRepository(database, workspaceId);
  const mailing = new MailingRepository(database, workspaceId);

  if (name === 'get_workspace_overview') {
    const [usage, limits] = await Promise.all([
      getWorkspaceQuotaUsage(database, workspaceId),
      Promise.resolve(resolveWorkspaceQuotas(bindings))
    ]);
    return { workspaceId, usage, limits };
  }
  if (name === 'search_laptops') {
    const rows = await inventory.listLaptops({
      search: typeof args.search === 'string' ? args.search : undefined,
      status: typeof args.status === 'string' ? args.status : undefined
    });
    return { count: rows.length, items: rows.slice(0, 25) };
  }
  if (name === 'search_users') {
    const rows = await inventory.listUsers({
      search: typeof args.search === 'string' ? args.search : undefined,
      status: typeof args.status === 'string' ? args.status : undefined
    });
    return { count: rows.length, items: rows.slice(0, 25) };
  }
  if (name === 'list_tickets') {
    const rows = await tickets.getTickets({
      status: typeof args.status === 'string' ? args.status : undefined
    });
    return { count: rows.length, items: rows.slice(0, 25) };
  }
  if (name === 'list_mailing_lists') {
    const rows = await mailing.listMailingLists();
    return { count: rows.length, items: rows.slice(0, 50) };
  }
  throw new Error(`Không hỗ trợ công cụ MCP: ${name}`);
}

interface ProviderConfig {
  provider: string;
  model: string;
  apiKey: string;
}

async function resolveWorkspaceAiProvider(
  database: SqlDatabase,
  workspaceId: string
): Promise<ProviderConfig | null> {
  const rows = await database.all<{ key: string; value: string | null }>(
    `SELECT setting_key AS key, setting_value AS value
     FROM system_settings
     WHERE workspace_id = ?
       AND setting_key IN ('ai_agent_provider', 'ai_agent_model', 'ai_agent_api_keys')`,
    [workspaceId]
  );
  const map = new Map(rows.map(r => [r.key, r.value || '']));
  const provider = (map.get('ai_agent_provider') || 'gemini').trim().toLowerCase();
  const model = (map.get('ai_agent_model') || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini')).trim();
  const rawKeys = map.get('ai_agent_api_keys') || '[]';
  let tokens: Array<{ provider?: string; value?: string; enabled?: boolean }> = [];
  try {
    const parsed = JSON.parse(rawKeys);
    if (Array.isArray(parsed)) {
      tokens = parsed.map(item => typeof item === 'string' ? { provider: 'gemini', value: item, enabled: true } : item);
    }
  } catch {
    tokens = [];
  }
  const active = tokens.find(t => t?.enabled !== false && t?.value?.trim() && (!t.provider || t.provider.toLowerCase() === provider))
    || tokens.find(t => t?.enabled !== false && t?.value?.trim());
  if (!active?.value?.trim()) return null;
  return {
    provider: (active.provider || provider).toLowerCase(),
    model,
    apiKey: active.value.trim()
  };
}

export async function runPortableAiCopilot(
  database: SqlDatabase,
  workspaceId: string,
  bindings: PortableBindings,
  prompt: string,
  history: Array<{ role: string; content: string }> = []
): Promise<{ reply: string; toolCallsExecuted: Array<{ tool: string; summary: string }> }> {
  const [usage, limits, laptops, users, tickets] = await Promise.all([
    getWorkspaceQuotaUsage(database, workspaceId),
    Promise.resolve(resolveWorkspaceQuotas(bindings)),
    new InventoryRepository(database, workspaceId).listLaptops({}),
    new InventoryRepository(database, workspaceId).listUsers({}),
    new TicketRepository(database, workspaceId).getTickets({})
  ]);

  const inStockLaptops = laptops.filter(l => l.status === 'IN_STOCK').length;
  const inUseLaptops = laptops.filter(l => l.status === 'IN_USE').length;
  const activeUsers = users.filter(u => u.status === 'ACTIVE').length;
  const openTickets = tickets.filter(t => t.status !== 'COMPLETED' && t.status !== 'ARCHIVED').length;

  const toolCallsExecuted = [
    { tool: 'get_workspace_overview', summary: `${usage.assets} assets, ${usage.users} users, ${openTickets} open tickets` }
  ];

  const providerConfig = await resolveWorkspaceAiProvider(database, workspaceId);
  if (!providerConfig) {
    const reply = [
      `**Tổng quan nhanh Workspace hiện tại:**`,
      `- Thiết bị: **${usage.assets}/${limits.maxAssets}** (Laptop: ${laptops.length} — đang dùng ${inUseLaptops}, tồn kho ${inStockLaptops})`,
      `- Nhân sự: **${usage.users}/${limits.maxUsers}** (đang làm việc: ${activeUsers})`,
      `- Bản quyền phần mềm: **${usage.licenses}/${limits.maxLicenses}**`,
      `- Ticket đang mở: **${openTickets}** (tổng chưa lưu trữ: ${usage.tickets}/${limits.maxTickets})`,
      ``,
      `_Để bật trả lời hội thoại nâng cao bằng AI (Gemini / OpenAI / DeepSeek / OpenRouter), hãy thêm API key trong **Cài đặt → Tích hợp & Webhook → AI Agent**._`
    ].join('\n');
    return { reply, toolCallsExecuted };
  }

  const systemPrompt = [
    'You are the CyberSMA IT Asset Management AI Copilot. Answer concisely in the same language as the user.',
    `Current workspace summary: assets=${usage.assets}/${limits.maxAssets} (laptops=${laptops.length}, inUse=${inUseLaptops}, inStock=${inStockLaptops}), users=${usage.users}/${limits.maxUsers} (active=${activeUsers}), licenses=${usage.licenses}/${limits.maxLicenses}, openTickets=${openTickets}.`,
    `Sample laptops (up to 15): ${JSON.stringify(laptops.slice(0, 15).map(l => ({ serial: l.serialNumber, model: l.model, status: l.status, user: l.employeeName, dept: l.department })))}`,
    `Sample users (up to 15): ${JSON.stringify(users.slice(0, 15).map(u => ({ id: u.employeeId, name: u.fullName, email: u.email, dept: u.department, status: u.status })))}`
  ].join('\n');

  if (providerConfig.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(providerConfig.model)}:generateContent?key=${encodeURIComponent(providerConfig.apiKey)}`;
    const contents = [
      ...history.slice(-8).map(item => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(item.content || '') }]
      })),
      { role: 'user', parts: [{ text: prompt }] }
    ];
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents
      })
    });
    const payload = await response.json().catch(() => ({})) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(payload.error?.message || `Gemini API trả lỗi HTTP ${response.status}`);
    }
    const text = payload.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
    return { reply: text || 'AI không trả về nội dung.', toolCallsExecuted };
  }

  const endpointByProvider: Record<string, string> = {
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions'
  };
  const endpoint = endpointByProvider[providerConfig.provider];
  if (!endpoint) {
    throw new Error(`Provider "${providerConfig.provider}" chưa hỗ trợ trực tiếp trên runtime Cloudflare`);
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${providerConfig.apiKey}`
    },
    body: JSON.stringify({
      model: providerConfig.model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.slice(-8).map(item => ({
          role: item.role === 'assistant' ? 'assistant' : 'user',
          content: String(item.content || '')
        })),
        { role: 'user', content: prompt }
      ]
    })
  });
  const payload = await response.json().catch(() => ({})) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `AI API trả lỗi HTTP ${response.status}`);
  }
  const text = payload.choices?.[0]?.message?.content?.trim();
  return { reply: text || 'AI không trả về nội dung.', toolCallsExecuted };
}
