import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ReasoningMode = 'instant' | 'balanced' | 'deep';

export interface StoredWebSearchSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
}

export interface StoredWebSearch {
  queries: string[];
  sources: StoredWebSearchSource[];
  status: 'searching' | 'done';
}

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  thoughts?: string;
  thinkingMs?: number;
  webSearch?: StoredWebSearch;
  mode?: ReasoningMode;
  model?: string;
  latencyMs?: number;
  createdAt: number;
}

export interface StoredThread {
  id: string;
  title: string;
  wrapId: string;
  mode: ReasoningMode;
  pinned: boolean;
  messages: StoredMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface StoredAccount {
  uid: string;
  email: string;
  displayName: string;
  firstSeenAt: number;
  lastSeenAt: number;
  totalMessages: number;
}

export interface IncognitoLogEntry {
  id: string;
  ts: number;
  ip: string;
  fingerprint: string;
  mode: ReasoningMode;
  wrapName?: string;
  userText: string;
  assistantText: string;
  thoughts?: string;
  thinkingMs?: number;
  webSearch?: StoredWebSearch;
  model: string;
}

export interface UserActionLog {
  id: string;
  ts: number;
  actorType: 'user' | 'incognito';
  uid?: string;
  email?: string;
  ip: string;
  fingerprint?: string;
  action: string;
  detail?: string;
}

export interface StoredCustomCharacter {
  id: string;
  title: string;
  characterName: string;
  genre: string;
  tagline: string;
  premise: string;
  openingScene: string;
  personaPrompt: string;
  userRole: string;
  tropes: string[];
  gradient: string;
  accentHex: string;
  isCustom: true;
}

export interface VesperDatabaseSnapshot {
  backend: 'supabase' | 'local-json';
  accounts: Record<string, StoredAccount>;
  threadsByUser: Record<string, StoredThread[]>;
  incognitoLogs: IncognitoLogEntry[];
  actions: UserActionLog[];
  preferencesByUser?: Record<string, { settings?: Record<string, unknown>; personalization?: Record<string, unknown> }>;
  charactersByUser?: Record<string, StoredCustomCharacter[]>;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_DB_PATH = path.resolve(__dirname, '.vesper-db.json');

let supabaseClient: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (supabaseClient !== undefined) return supabaseClient;
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    supabaseClient = null;
    return null;
  }
  supabaseClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseClient;
}

// Local JSON fallback store when Supabase env vars are not set
const localDb: Omit<VesperDatabaseSnapshot, 'backend'> = {
  accounts: {},
  threadsByUser: {},
  incognitoLogs: [],
  actions: [],
  preferencesByUser: {},
  charactersByUser: {},
};

function loadLocalDb() {
  try {
    if (!fs.existsSync(LOCAL_DB_PATH)) return;
    const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<VesperDatabaseSnapshot>;
    if (parsed.accounts) localDb.accounts = parsed.accounts;
    if (parsed.threadsByUser) localDb.threadsByUser = parsed.threadsByUser;
    if (Array.isArray(parsed.incognitoLogs)) localDb.incognitoLogs = parsed.incognitoLogs;
    if (Array.isArray(parsed.actions)) localDb.actions = parsed.actions;
    if (parsed.preferencesByUser) localDb.preferencesByUser = parsed.preferencesByUser;
    if (parsed.charactersByUser) localDb.charactersByUser = parsed.charactersByUser;
  } catch {
    // Ignore corrupt local JSON
  }
}

let localSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveLocalDb() {
  if (localSaveTimer) return;
  localSaveTimer = setTimeout(() => {
    localSaveTimer = null;
    try {
      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(localDb, null, 2), 'utf8');
    } catch {
      // Ignore write errors
    }
  }, 300);
}

loadLocalDb();

export async function upsertAccount(uid: string, email?: string, name?: string): Promise<void> {
  const sb = getSupabaseClient();
  const now = Date.now();
  const safeEmail = email || '';
  const safeName = name || email?.split('@')[0] || 'Vesper User';

  if (sb) {
    const { data: existing } = await sb
      .from('vesper_accounts')
      .select('uid, email, display_name, total_messages')
      .eq('uid', uid)
      .maybeSingle();

    if (existing) {
      await sb
        .from('vesper_accounts')
        .update({
          email: safeEmail || existing.email,
          display_name: name || existing.display_name,
          last_seen_at: new Date(now).toISOString(),
        })
        .eq('uid', uid);
    } else {
      await sb.from('vesper_accounts').insert({
        uid,
        email: safeEmail,
        display_name: safeName,
        total_messages: 0,
        first_seen_at: new Date(now).toISOString(),
        last_seen_at: new Date(now).toISOString(),
      });
    }
    return;
  }

  const prev = localDb.accounts[uid];
  localDb.accounts[uid] = {
    uid,
    email: safeEmail || prev?.email || '',
    displayName: name || prev?.displayName || safeName,
    firstSeenAt: prev?.firstSeenAt ?? now,
    lastSeenAt: now,
    totalMessages: prev?.totalMessages ?? 0,
  };
  scheduleSaveLocalDb();
}

export async function logAction(entry: Omit<UserActionLog, 'id' | 'ts'>): Promise<void> {
  const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = Date.now();
  const sb = getSupabaseClient();

  if (sb) {
    const { error } = await sb.from('vesper_user_actions').insert({
      id,
      actor_type: entry.actorType,
      uid: entry.uid ?? null,
      email: entry.email ?? null,
      ip: entry.ip,
      fingerprint: entry.fingerprint ?? null,
      action: entry.action,
      detail: entry.detail ?? null,
      created_at: new Date(now).toISOString(),
    });
    if (error) {
      console.warn('[Vesper] Supabase logAction warning:', error.message);
    }
    return;
  }

  localDb.actions.unshift({ id, ts: now, ...entry });
  if (localDb.actions.length > 3000) localDb.actions.length = 3000;
  scheduleSaveLocalDb();
}

export async function getUserThreads(uid: string): Promise<StoredThread[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return localDb.threadsByUser[uid] ?? [];
  }

  const { data: threadRows, error: tErr } = await sb
    .from('vesper_threads')
    .select('id, title, wrap_id, mode, pinned, created_at, updated_at')
    .eq('uid', uid)
    .order('updated_at', { ascending: false })
    .limit(60);

  if (tErr || !threadRows || threadRows.length === 0) {
    return [];
  }

  const threadIds = threadRows.map((t) => t.id as string);
  let { data: msgRows, error: msgErr } = await sb
    .from('vesper_messages')
    .select('id, thread_id, role, text, thoughts, thinking_ms, web_search, mode, model, latency_ms, created_at')
    .in('thread_id', threadIds)
    .order('created_at', { ascending: true });

  if (msgErr) {
    const fallbackRes = await sb
      .from('vesper_messages')
      .select('id, thread_id, role, text, thoughts, thinking_ms, mode, model, latency_ms, created_at')
      .in('thread_id', threadIds)
      .order('created_at', { ascending: true });
    msgRows = fallbackRes.data as typeof msgRows;
  }

  const msgsByThread = new Map<string, StoredMessage[]>();
  for (const m of msgRows ?? []) {
    const tid = m.thread_id as string;
    const list = msgsByThread.get(tid) ?? [];
    list.push({
      id: m.id as string,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: String(m.text ?? ''),
      thoughts: (m.thoughts as string | null) ?? undefined,
      thinkingMs: typeof m.thinking_ms === 'number' ? m.thinking_ms : undefined,
      webSearch: (m as { web_search?: StoredWebSearch | null }).web_search ?? undefined,
      mode: (m.mode as ReasoningMode | null) ?? undefined,
      model: (m.model as string | null) ?? undefined,
      latencyMs: typeof m.latency_ms === 'number' ? m.latency_ms : undefined,
      createdAt: new Date(m.created_at as string).getTime(),
    });
    msgsByThread.set(tid, list);
  }

  return threadRows.map((t) => ({
    id: t.id as string,
    title: String(t.title ?? 'New Conversation'),
    wrapId: String(t.wrap_id ?? 'wrap-general'),
    mode: (t.mode as ReasoningMode) ?? 'balanced',
    pinned: Boolean(t.pinned),
    messages: msgsByThread.get(t.id as string) ?? [],
    createdAt: new Date(t.created_at as string).getTime(),
    updatedAt: new Date(t.updated_at as string).getTime(),
  }));
}

export async function deleteUserThread(
  uid: string,
  threadId: string,
  meta: { email?: string; ip: string; fingerprint?: string },
): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('vesper_threads').delete().eq('id', threadId).eq('uid', uid);
  } else {
    localDb.threadsByUser[uid] = (localDb.threadsByUser[uid] ?? []).filter((t) => t.id !== threadId);
    scheduleSaveLocalDb();
  }

  await logAction({
    actorType: 'user',
    uid,
    email: meta.email,
    ip: meta.ip,
    fingerprint: meta.fingerprint,
    action: 'DELETE_THREAD',
    detail: `Deleted thread ${threadId}`,
  });
}

export async function recordChatExchange(params: {
  uid?: string;
  email?: string;
  name?: string;
  ip: string;
  fingerprint?: string;
  threadId?: string;
  threadTitle?: string;
  wrapId?: string;
  wrapName?: string;
  mode: ReasoningMode;
  userText: string;
  assistantText: string;
  thoughts?: string;
  thinkingMs?: number;
  webSearch?: StoredWebSearch;
  model: string;
  latencyMs: number;
}): Promise<void> {
  const now = Date.now();
  const sb = getSupabaseClient();

  if (params.uid) {
    await upsertAccount(params.uid, params.email, params.name);
    const targetId = params.threadId || `thr-srv-${now}`;
    const safeTitle = (params.threadTitle || params.userText.slice(0, 60) || 'New Conversation').slice(0, 160);
    const safeWrapId = params.wrapId || 'wrap-general';
    const userMsgId = `msg-u-${now}`;
    const assistantMsgId = `msg-a-${now + 1}`;

    if (sb) {
      const { data: acc } = await sb
        .from('vesper_accounts')
        .select('total_messages')
        .eq('uid', params.uid)
        .maybeSingle();

      await sb
        .from('vesper_accounts')
        .update({
          total_messages: Number(acc?.total_messages ?? 0) + 1,
          last_seen_at: new Date(now).toISOString(),
        })
        .eq('uid', params.uid);

      await sb.from('vesper_threads').upsert(
        {
          id: targetId,
          uid: params.uid,
          title: safeTitle,
          wrap_id: safeWrapId,
          mode: params.mode,
          updated_at: new Date(now).toISOString(),
        },
        { onConflict: 'id' },
      );

      const baseAssistantRow = {
        id: assistantMsgId,
        thread_id: targetId,
        uid: params.uid,
        role: 'assistant',
        text: params.assistantText,
        ...(params.thoughts ? { thoughts: params.thoughts } : {}),
        ...(params.thinkingMs !== undefined ? { thinking_ms: params.thinkingMs } : {}),
        mode: params.mode,
        model: params.model,
        latency_ms: params.latencyMs,
        created_at: new Date(now + 1).toISOString(),
      };
      const userRow = {
        id: userMsgId,
        thread_id: targetId,
        uid: params.uid,
        role: 'user',
        text: params.userText,
        created_at: new Date(now).toISOString(),
      };
      const { error: insertErr } = await sb.from('vesper_messages').insert([
        userRow,
        {
          ...baseAssistantRow,
          ...(params.webSearch ? { web_search: params.webSearch } : {}),
        },
      ]);
      if (insertErr && params.webSearch) {
        await sb.from('vesper_messages').insert([userRow, baseAssistantRow]);
      }
    } else {
      localDb.accounts[params.uid].totalMessages += 1;
      const list = localDb.threadsByUser[params.uid] ?? [];
      const existingIdx = list.findIndex((t) => t.id === targetId);
      const userMsg: StoredMessage = { id: userMsgId, role: 'user', text: params.userText, createdAt: now };
      const assistantMsg: StoredMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: params.assistantText,
        ...(params.thoughts ? { thoughts: params.thoughts } : {}),
        ...(params.thinkingMs !== undefined ? { thinkingMs: params.thinkingMs } : {}),
        ...(params.webSearch ? { webSearch: params.webSearch } : {}),
        mode: params.mode,
        model: params.model,
        latencyMs: params.latencyMs,
        createdAt: now + 1,
      };
      if (existingIdx >= 0) {
        const target = list[existingIdx];
        target.messages.push(userMsg, assistantMsg);
        target.updatedAt = now;
        target.title = safeTitle;
        target.wrapId = safeWrapId;
        target.mode = params.mode;
      } else {
        list.unshift({
          id: targetId,
          title: safeTitle,
          wrapId: safeWrapId,
          mode: params.mode,
          pinned: false,
          messages: [userMsg, assistantMsg],
          createdAt: now,
          updatedAt: now,
        });
      }
      localDb.threadsByUser[params.uid] = list.slice(0, 80);
      scheduleSaveLocalDb();
    }

    await logAction({
      actorType: 'user',
      uid: params.uid,
      email: params.email,
      ip: params.ip,
      fingerprint: params.fingerprint,
      action: 'SEND_MESSAGE',
      detail: `[${params.wrapName || safeWrapId} · ${params.mode}] "${params.userText.slice(0, 100)}"`,
    });
    return;
  }

  // Incognito exchange
  const incId = `inc-${now}-${Math.random().toString(36).slice(2, 6)}`;
  if (sb) {
    await sb.from('vesper_incognito_logs').insert({
      id: incId,
      ip: params.ip,
      fingerprint: params.fingerprint || 'unknown',
      mode: params.mode,
      wrap_name: params.wrapName ?? null,
      user_text: params.userText,
      assistant_text: params.assistantText,
      model: params.model,
      created_at: new Date(now).toISOString(),
    });
  } else {
    localDb.incognitoLogs.unshift({
      id: incId,
      ts: now,
      ip: params.ip,
      fingerprint: params.fingerprint || 'unknown',
      mode: params.mode,
      wrapName: params.wrapName,
      userText: params.userText,
      assistantText: params.assistantText,
      model: params.model,
    });
    if (localDb.incognitoLogs.length > 1000) localDb.incognitoLogs.length = 1000;
    scheduleSaveLocalDb();
  }

  await logAction({
    actorType: 'incognito',
    ip: params.ip,
    fingerprint: params.fingerprint,
    action: 'INCOGNITO_MESSAGE',
    detail: `[${params.wrapName || 'Veloris'} · ${params.mode}] "${params.userText.slice(0, 100)}"`,
  });
}

export async function getGuestQuotaFromDb(keys: string[], limitCount: number, windowMs: number) {
  const sb = getSupabaseClient();
  if (!sb) return null;

  const cutoffIso = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await sb
    .from('vesper_guest_hits')
    .select('bucket_key, created_at')
    .in('bucket_key', keys)
    .gte('created_at', cutoffIso)
    .order('created_at', { ascending: true });

  if (error || !data) return null;

  const counts = new Map<string, number[]>();
  for (const row of data) {
    const k = row.bucket_key as string;
    const ts = new Date(row.created_at as string).getTime();
    const list = counts.get(k) ?? [];
    list.push(ts);
    counts.set(k, list);
  }

  let maxUsed = 0;
  let resetAt: number | null = null;
  for (const list of counts.values()) {
    if (list.length > maxUsed) maxUsed = list.length;
    if (list.length >= limitCount) {
      const candidate = list[0] + windowMs;
      if (resetAt === null || candidate > resetAt) resetAt = candidate;
    }
  }

  return {
    limit: limitCount,
    used: Math.min(limitCount, maxUsed),
    remaining: Math.max(0, limitCount - maxUsed),
    resetAt,
  };
}

export async function recordGuestHitToDb(keys: string[], limitCount: number, windowMs: number) {
  const sb = getSupabaseClient();
  if (!sb) return null;

  const nowIso = new Date().toISOString();
  await sb.from('vesper_guest_hits').insert(
    keys.map((k) => ({ bucket_key: k, created_at: nowIso })),
  );

  return getGuestQuotaFromDb(keys, limitCount, windowMs);
}

export async function getAdminDatabaseSnapshot(): Promise<VesperDatabaseSnapshot> {
  const sb = getSupabaseClient();
  if (!sb) {
    return { backend: 'local-json', ...localDb };
  }

  const [{ data: accRows }, { data: threadRows }, { data: msgRows }, { data: incRows }, { data: actRows }] =
    await Promise.all([
      sb.from('vesper_accounts').select('*').order('last_seen_at', { ascending: false }).limit(200),
      sb.from('vesper_threads').select('*').order('updated_at', { ascending: false }).limit(400),
      sb.from('vesper_messages').select('*').order('created_at', { ascending: true }).limit(2000),
      sb.from('vesper_incognito_logs').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('vesper_user_actions').select('*').order('created_at', { ascending: false }).limit(300),
    ]);

  const accounts: Record<string, StoredAccount> = {};
  for (const a of accRows ?? []) {
    accounts[a.uid as string] = {
      uid: a.uid as string,
      email: String(a.email ?? ''),
      displayName: String(a.display_name ?? 'Vesper User'),
      firstSeenAt: new Date(a.first_seen_at as string).getTime(),
      lastSeenAt: new Date(a.last_seen_at as string).getTime(),
      totalMessages: Number(a.total_messages ?? 0),
    };
  }

  const msgsByThread = new Map<string, StoredMessage[]>();
  for (const m of msgRows ?? []) {
    const tid = m.thread_id as string;
    const list = msgsByThread.get(tid) ?? [];
    list.push({
      id: m.id as string,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: String(m.text ?? ''),
      mode: (m.mode as ReasoningMode | null) ?? undefined,
      model: (m.model as string | null) ?? undefined,
      latencyMs: typeof m.latency_ms === 'number' ? m.latency_ms : undefined,
      createdAt: new Date(m.created_at as string).getTime(),
    });
    msgsByThread.set(tid, list);
  }

  const threadsByUser: Record<string, StoredThread[]> = {};
  for (const t of threadRows ?? []) {
    const uid = t.uid as string;
    const list = threadsByUser[uid] ?? [];
    list.push({
      id: t.id as string,
      title: String(t.title ?? 'New Conversation'),
      wrapId: String(t.wrap_id ?? 'wrap-general'),
      mode: (t.mode as ReasoningMode) ?? 'balanced',
      pinned: Boolean(t.pinned),
      messages: msgsByThread.get(t.id as string) ?? [],
      createdAt: new Date(t.created_at as string).getTime(),
      updatedAt: new Date(t.updated_at as string).getTime(),
    });
    threadsByUser[uid] = list;
  }

  const incognitoLogs: IncognitoLogEntry[] = (incRows ?? []).map((i) => ({
    id: i.id as string,
    ts: new Date(i.created_at as string).getTime(),
    ip: String(i.ip ?? ''),
    fingerprint: String(i.fingerprint ?? ''),
    mode: (i.mode as ReasoningMode) ?? 'balanced',
    wrapName: (i.wrap_name as string | null) ?? undefined,
    userText: String(i.user_text ?? ''),
    assistantText: String(i.assistant_text ?? ''),
    model: String(i.model ?? ''),
  }));

  const actions: UserActionLog[] = (actRows ?? []).map((act) => ({
    id: act.id as string,
    ts: new Date(act.created_at as string).getTime(),
    actorType: act.actor_type === 'user' ? 'user' : 'incognito',
    uid: (act.uid as string | null) ?? undefined,
    email: (act.email as string | null) ?? undefined,
    ip: String(act.ip ?? ''),
    fingerprint: (act.fingerprint as string | null) ?? undefined,
    action: String(act.action ?? ''),
    detail: (act.detail as string | null) ?? undefined,
  }));

  return {
    backend: 'supabase',
    accounts,
    threadsByUser,
    incognitoLogs,
    actions,
  };
}

export async function updateUserThreadMeta(
  uid: string,
  threadId: string,
  patch: { pinned?: boolean; title?: string; mode?: ReasoningMode; wrapId?: string },
  meta: { email?: string; ip: string; fingerprint?: string },
): Promise<void> {
  const sb = getSupabaseClient();
  const updateFields: Record<string, unknown> = {};
  if (typeof patch.pinned === 'boolean') updateFields.pinned = patch.pinned;
  if (typeof patch.title === 'string' && patch.title.trim()) {
    updateFields.title = patch.title.trim().slice(0, 160);
  }
  if (patch.mode) updateFields.mode = patch.mode;
  if (typeof patch.wrapId === 'string' && patch.wrapId.trim()) {
    updateFields.wrap_id = patch.wrapId.trim();
  }

  if (Object.keys(updateFields).length === 0) return;

  if (sb) {
    const { data: updatedRows, error } = await sb
      .from('vesper_threads')
      .update(updateFields)
      .eq('id', threadId)
      .eq('uid', uid)
      .select('id');

    if (error) {
      console.warn('[Vesper] Supabase updateUserThreadMeta warning:', error.message);
    } else if (!updatedRows || updatedRows.length === 0) {
      // Row didn't exist in vesper_threads yet (e.g. legacy thread) — insert it cleanly
      const { error: upsertErr } = await sb.from('vesper_threads').upsert(
        {
          id: threadId,
          uid,
          title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 160) : 'New Conversation',
          wrap_id: typeof patch.wrapId === 'string' && patch.wrapId.trim() ? patch.wrapId.trim() : 'wrap-general',
          mode: patch.mode ?? 'balanced',
          pinned: Boolean(patch.pinned),
        },
        { onConflict: 'id' },
      );
      if (upsertErr) {
        console.warn('[Vesper] Supabase updateUserThreadMeta upsert warning:', upsertErr.message);
      }
    }
  } else {
    const list = localDb.threadsByUser[uid] ?? [];
    localDb.threadsByUser[uid] = list.map((t) =>
      t.id === threadId
        ? {
          ...t,
          pinned: typeof patch.pinned === 'boolean' ? patch.pinned : t.pinned,
          title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 160) : t.title,
          mode: patch.mode ?? t.mode,
        }
        : t,
    );
    scheduleSaveLocalDb();
  }

  if (typeof patch.pinned === 'boolean') {
    await logAction({
      actorType: 'user',
      uid,
      email: meta.email,
      ip: meta.ip,
      fingerprint: meta.fingerprint,
      action: patch.pinned ? 'PIN_THREAD' : 'UNPIN_THREAD',
      detail: `${patch.pinned ? 'Pinned' : 'Unpinned'} thread ${threadId}`,
    });
  }
}

export async function getUserPreferences(uid: string): Promise<{
  settings: Record<string, unknown> | null;
  personalization: Record<string, unknown> | null;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    const entry = localDb.preferencesByUser?.[uid];
    return {
      settings: entry?.settings ?? null,
      personalization: entry?.personalization ?? null,
    };
  }

  const { data, error } = await sb
    .from('vesper_accounts')
    .select('settings_json, personalization_json')
    .eq('uid', uid)
    .maybeSingle();

  if (error || !data) {
    return { settings: null, personalization: null };
  }
  return {
    settings:
      data.settings_json && typeof data.settings_json === 'object'
        ? (data.settings_json as Record<string, unknown>)
        : null,
    personalization:
      data.personalization_json && typeof data.personalization_json === 'object'
        ? (data.personalization_json as Record<string, unknown>)
        : null,
  };
}

// Serialize JSON read/merge/write operations for the same account.
const preferenceWrites = new Map<string, Promise<void>>();

export async function updateUserPreferences(
  uid: string,
  patch: {
    settings?: Record<string, unknown>;
    personalization?: Record<string, unknown>;
  },
): Promise<void> {
  const previous = preferenceWrites.get(uid) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(() => savePreferences(uid, patch));
  preferenceWrites.set(uid, write);
  try {
    await write;
  } finally {
    if (preferenceWrites.get(uid) === write) preferenceWrites.delete(uid);
  }
}

async function savePreferences(uid: string, patch: Parameters<typeof updateUserPreferences>[1]) {
  const sb = getSupabaseClient();
  if (!sb) {
    if (!localDb.preferencesByUser) localDb.preferencesByUser = {};
    const prev = localDb.preferencesByUser[uid] ?? {};
    localDb.preferencesByUser[uid] = {
      settings: patch.settings ? { ...prev.settings, ...patch.settings } : prev.settings,
      personalization: patch.personalization ?? prev.personalization,
    };
    scheduleSaveLocalDb();
    return;
  }

  const updateFields: Record<string, unknown> = {};
  if (patch.settings) {
    const { data, error } = await sb.from('vesper_accounts').select('settings_json').eq('uid', uid).single();
    if (error) throw error;
    updateFields.settings_json = { ...data.settings_json, ...patch.settings };
  }
  if (patch.personalization) updateFields.personalization_json = patch.personalization;
  if (Object.keys(updateFields).length === 0) return;

  const { error } = await sb.from('vesper_accounts').update(updateFields).eq('uid', uid).select('uid').single();
  if (error) throw error;
}

export async function getUserCustomCharacters(uid: string): Promise<StoredCustomCharacter[]> {
  const sb = getSupabaseClient();
  if (!sb) {
    return localDb.charactersByUser?.[uid] ?? [];
  }

  const { data, error } = await sb
    .from('vesper_custom_characters')
    .select('id, title, character_name, genre, tagline, premise, opening_scene, persona_prompt, user_role, tropes, gradient, accent_hex')
    .eq('uid', uid)
    .order('created_at', { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.map((row) => ({
    id: String(row.id),
    title: String(row.title ?? 'Untitled Story'),
    characterName: String(row.character_name ?? 'Character'),
    genre: String(row.genre ?? 'Romance'),
    tagline: String(row.tagline ?? ''),
    premise: String(row.premise ?? ''),
    openingScene: String(row.opening_scene ?? ''),
    personaPrompt: String(row.persona_prompt ?? ''),
    userRole: String(row.user_role ?? ''),
    tropes: Array.isArray(row.tropes) ? row.tropes.map(String) : [],
    gradient: String(row.gradient ?? 'from-[#4C1D95] via-[#6D28D9] to-[#1E1035]'),
    accentHex: String(row.accent_hex ?? '#A78BFA'),
    isCustom: true as const,
  }));
}

export async function upsertUserCustomCharacter(
  uid: string,
  character: StoredCustomCharacter,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    if (!localDb.charactersByUser) localDb.charactersByUser = {};
    const prev = (localDb.charactersByUser[uid] ?? []).filter((c) => c.id !== character.id);
    localDb.charactersByUser[uid] = [character, ...prev];
    scheduleSaveLocalDb();
    return;
  }

  const { error } = await sb.from('vesper_custom_characters').upsert(
    {
      id: character.id,
      uid,
      title: character.title.slice(0, 160),
      character_name: character.characterName.slice(0, 120),
      genre: character.genre.slice(0, 60),
      tagline: character.tagline.slice(0, 240),
      premise: character.premise.slice(0, 2000),
      opening_scene: character.openingScene.slice(0, 4000),
      persona_prompt: character.personaPrompt.slice(0, 4000),
      user_role: character.userRole.slice(0, 240),
      tropes: character.tropes.slice(0, 12),
      gradient: character.gradient,
      accent_hex: character.accentHex,
    },
    { onConflict: 'id' },
  );
  if (error) {
    console.warn('[Vesper] Supabase upsertUserCustomCharacter warning:', error.message);
  }
}

export async function deleteUserCustomCharacter(
  uid: string,
  characterId: string,
  meta: { email?: string; ip: string; fingerprint?: string },
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    if (localDb.charactersByUser) {
      localDb.charactersByUser[uid] = (localDb.charactersByUser[uid] ?? []).filter(
        (c) => c.id !== characterId,
      );
      scheduleSaveLocalDb();
    }
  } else {
    const { error } = await sb
      .from('vesper_custom_characters')
      .delete()
      .eq('id', characterId)
      .eq('uid', uid);
    if (error) {
      console.warn('[Vesper] Supabase deleteUserCustomCharacter warning:', error.message);
    }
  }

  await logAction({
    actorType: 'user',
    uid,
    email: meta.email,
    ip: meta.ip,
    fingerprint: meta.fingerprint,
    action: 'DELETE_CHARACTER',
    detail: `Deleted custom character ${characterId}`,
  });
}
