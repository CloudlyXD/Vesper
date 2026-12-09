import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ReasoningMode = 'instant' | 'balanced' | 'deep';

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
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

export interface VesperDatabaseSnapshot {
  backend: 'supabase' | 'local-json';
  accounts: Record<string, StoredAccount>;
  threadsByUser: Record<string, StoredThread[]>;
  incognitoLogs: IncognitoLogEntry[];
  actions: UserActionLog[];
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
  const { data: msgRows } = await sb
    .from('vesper_messages')
    .select('id, thread_id, role, text, mode, model, latency_ms, created_at')
    .in('thread_id', threadIds)
    .order('created_at', { ascending: true });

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

      await sb.from('vesper_messages').insert([
        {
          id: userMsgId,
          thread_id: targetId,
          uid: params.uid,
          role: 'user',
          text: params.userText,
          created_at: new Date(now).toISOString(),
        },
        {
          id: assistantMsgId,
          thread_id: targetId,
          uid: params.uid,
          role: 'assistant',
          text: params.assistantText,
          mode: params.mode,
          model: params.model,
          latency_ms: params.latencyMs,
          created_at: new Date(now + 1).toISOString(),
        },
      ]);
    } else {
      localDb.accounts[params.uid].totalMessages += 1;
      const list = localDb.threadsByUser[params.uid] ?? [];
      const existingIdx = list.findIndex((t) => t.id === targetId);
      const userMsg: StoredMessage = { id: userMsgId, role: 'user', text: params.userText, createdAt: now };
      const assistantMsg: StoredMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: params.assistantText,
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
