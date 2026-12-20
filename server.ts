import 'dotenv/config';
import { completeAnswer, reportGuidance, resumeInstruction } from './src/utils/responseDepth';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

import { getApp, getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  deleteUserCustomCharacter,
  deleteUserThread,
  getAdminDatabaseSnapshot,
  getGuestQuotaFromDb,
  getSupabaseClient,
  getUserCustomCharacters,
  getUserPreferences,
  getUserThreads,
  logAction,
  recordChatExchange,
  recordGuestHitToDb,
  updateUserPreferences,
  updateUserThreadMeta,
  upsertAccount,
  upsertUserCustomCharacter,
  type ReasoningMode,
  type StoredCustomCharacter,
} from './serverDb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const NVIDIA_INVOKE_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODEL_ID = 'moonshotai/kimi-k3.1-pro';
const DEFAULT_NVIDIA_MODELS = [
  'moonshotai/kimi-k3.1-pro',
  'deepseek-ai/deepseek-v4.1-flash',
  'qwen/qwen4-35b-a3b',
];

function getNvidiaApiKey(): string {
  return process.env.NVIDIA_API_KEY?.trim() || process.env.NGC_API_KEY?.trim() || '';
}

function getNvidiaModels(): string[] {
  const configured = process.env.NVIDIA_MODELS?.split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return configured && configured.length > 0 ? configured : DEFAULT_NVIDIA_MODELS;
}

async function fetchNvidiaChatCompletion(params: {
  apiKey: string;
  body: Record<string, unknown>;
  accept: 'application/json' | 'text/event-stream';
}): Promise<{ res: globalThis.Response; model: string }> {
  const models = getNvidiaModels();
  let lastRes: globalThis.Response | null = null;

  for (const model of models) {
    let payload: Record<string, unknown> = { ...params.body, model };
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(NVIDIA_INVOKE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
          Accept: params.accept,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        return { res, model };
      }

      lastRes = res;
      if ((res.status === 400 || res.status === 422) && 'reasoning_effort' in payload && attempt === 0) {
        const { reasoning_effort: _ignored, ...withoutEffort } = payload;
        payload = withoutEffort;
        continue;
      }
      // On 503 queue max_wait_ms, NVIDIA already waited ~15s on this model's GPU queue — jump straight to next model
      if (res.status === 503 || res.status === 404 || res.status === 429) {
        console.warn(`[Vesper] NVIDIA ${model} returned HTTP ${res.status}; trying next NVIDIA fallback...`);
        break;
      }
      if ((res.status === 502 || res.status === 504) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }
  }

  return { res: lastRes!, model: models[models.length - 1] ?? NVIDIA_MODEL_ID };
}

async function callNvidiaSimpleText(params: {
  apiKey: string;
  system?: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const msgs: Array<{ role: string; content: string }> = [];
  if (params.system) msgs.push({ role: 'system', content: params.system });
  msgs.push({ role: 'user', content: params.prompt });

  const { res } = await fetchNvidiaChatCompletion({
    apiKey: params.apiKey,
    accept: 'application/json',
    body: {
      messages: msgs,
      max_tokens: params.maxTokens ?? 1024,
      ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
      seed: 0,
      stream: false,
      reasoning_effort: 'low',
    },
  });
  if (!res.ok) {
    throw new Error(`NVIDIA API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return (data.choices?.[0]?.message?.content ?? '').trim();
}

async function streamNvidiaSimpleDeltas(params: {
  apiKey: string;
  system?: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
  onDelta: (delta: string) => void;
}): Promise<void> {
  const msgs: Array<{ role: string; content: string }> = [];
  if (params.system) msgs.push({ role: 'system', content: params.system });
  msgs.push({ role: 'user', content: params.prompt });

  const { res } = await fetchNvidiaChatCompletion({
    apiKey: params.apiKey,
    accept: 'text/event-stream',
    body: {
      messages: msgs,
      max_tokens: params.maxTokens ?? 1024,
      ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
      seed: 0,
      stream: true,
      reasoning_effort: 'low',
    },
  });
  if (!res.ok || !res.body) {
    throw new Error(`NVIDIA API HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payloadStr = trimmed.slice(5).trim();
      if (!payloadStr || payloadStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payloadStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content ?? '';
        if (delta) params.onDelta(delta);
      } catch {
        // Ignore partial keepalive frames
      }
    }
  }
}

const VALID_MODES = new Set<ReasoningMode>(['instant', 'balanced', 'deep']);

function getFirebaseAdminApp(): FirebaseAdminApp | null {
  if (getApps().length > 0) {
    return getApp();
  }
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    const projectId = parsed.projectId?.trim();
    if (!projectId || projectId === 'remixed-project-id') {
      return null;
    }
    return initializeApp({ projectId });
  } catch {
    return null;
  }
}

async function verifyBearerUser(
  req: Pick<Request, 'header'>,
): Promise<{ ok: true; uid: string; email?: string; name?: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in with Google to run live AI requests.',
    };
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    return {
      ok: false,
      status: 503,
      error: 'Authentication verification is not configured on the server.',
    };
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (decoded.email_verified === false) {
      return {
        ok: false,
        status: 403,
        error: 'A verified Google account email is required.',
      };
    }
    return {
      ok: true,
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Your session expired. Sign in with Google again to continue.',
    };
  }
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  text: string;
  image?: {
    mimeType: string;
    data: string;
  };
}

interface ChatRequestBody {
  webSearch?: boolean;
  messages?: IncomingMessage[];
  systemInstruction?: string;
  generalChat?: boolean;
  mode?: ReasoningMode;
  stream?: boolean;
  threadId?: string;
  threadTitle?: string;
  wrapId?: string;
  wrapName?: string;
}

function isAdminAuthorized(req: Request): boolean {
  const configuredKey = process.env.ADMIN_KEY?.trim();
  const providedKey =
    (typeof req.query.key === 'string' ? req.query.key : '') ||
    req.header('x-admin-key') ||
    '';

  if (configuredKey) {
    return providedKey === configuredKey;
  }
  const ip = getClientIp(req);
  return ip === '127.0.0.1' || ip === '::1';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface EnhanceRequestBody {
  draft?: string;
  wrapName?: string;
}

const GUEST_LIMIT = 10;
const GUEST_WINDOW_MS = 24 * 60 * 60 * 1000;
const GUEST_COOKIE_NAME = 'vesper_gid';
const GUEST_STORE_PATH = path.resolve(__dirname, '.vesper-guest-limits.json');
const GUEST_SIGNING_SECRET =
  process.env.GUEST_COOKIE_SECRET?.trim() ||
  crypto
    .createHash('sha256')
    .update(`${__dirname}:${process.env.GEMINI_API_KEY || 'vesper-local-guest-secret'}`)
    .digest('hex');

const guestBuckets = new Map<string, number[]>();

function loadGuestBuckets() {
  try {
    if (!fs.existsSync(GUEST_STORE_PATH)) return;
    const raw = fs.readFileSync(GUEST_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, number[]>;
    const cutoff = Date.now() - GUEST_WINDOW_MS;
    for (const [k, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const fresh = list.filter((ts) => typeof ts === 'number' && ts > cutoff);
      if (fresh.length > 0) {
        guestBuckets.set(k, fresh);
      }
    }
  } catch {
    // Ignore corrupt cache
  }
}

let guestSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveGuestBuckets() {
  if (guestSaveTimer) return;
  guestSaveTimer = setTimeout(() => {
    guestSaveTimer = null;
    try {
      const cutoff = Date.now() - GUEST_WINDOW_MS;
      const out: Record<string, number[]> = {};
      for (const [k, list] of guestBuckets.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length > 0) {
          out[k] = fresh;
        } else {
          guestBuckets.delete(k);
        }
      }
      fs.writeFileSync(GUEST_STORE_PATH, JSON.stringify(out), 'utf8');
    } catch {
      // Ignore write errors
    }
  }, 400);
}

loadGuestBuckets();

function signGuestId(id: string): string {
  const sig = crypto.createHmac('sha256', GUEST_SIGNING_SECRET).update(id).digest('hex').slice(0, 24);
  return `${id}.${sig}`;
}

function verifySignedGuestId(raw: string | undefined): string | null {
  if (!raw) return null;
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const id = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!/^[a-f0-9]{16,40}$/i.test(id)) return null;
  const expected = crypto.createHmac('sha256', GUEST_SIGNING_SECRET).update(id).digest('hex').slice(0, 24);
  if (sig.length !== expected.length) return null;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? id : null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function getClientIp(req: Pick<Request, 'header' | 'ip' | 'socket'>): string {
  const xff = req.header('x-forwarded-for');
  const rawIp = xff ? xff.split(',')[0].trim() : (req.ip || req.socket.remoteAddress || 'unknown');
  return rawIp.replace(/^::ffff:/, '');
}

function getOrCreateGuestKeys(req: Pick<Request, 'header' | 'ip' | 'socket'>, res: Response): string[] {
  const ip = getClientIp(req);
  const cookies = parseCookies(req.header('cookie'));
  let gid = verifySignedGuestId(cookies[GUEST_COOKIE_NAME]);

  if (!gid) {
    gid = crypto.randomBytes(16).toString('hex');
    const signed = signGuestId(gid);
    res.cookie(GUEST_COOKIE_NAME, signed, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 365 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  const ua = req.header('user-agent') ?? '';
  const lang = req.header('accept-language') ?? '';
  const chUa = req.header('sec-ch-ua') ?? '';
  const chPlat = req.header('sec-ch-ua-platform') ?? '';
  const serverBrowserHash = crypto
    .createHash('sha256')
    .update(`${ua}|${lang}|${chUa}|${chPlat}`)
    .digest('hex')
    .slice(0, 20);

  const keys = [
    `ip:${ip}`,
    `gid:${gid}`,
    `ua:${ip}:${serverBrowserHash}`,
  ];

  const clientFp = req.header('x-guest-fingerprint')?.trim();
  if (clientFp && /^[a-z0-9_-]{8,64}$/i.test(clientFp)) {
    keys.push(`fp:${clientFp}`);
  }

  return keys;
}

function getGuestQuota(keys: string[]) {
  const now = Date.now();
  const cutoff = now - GUEST_WINDOW_MS;
  let maxUsed = 0;
  let earliestResetAt: number | null = null;

  for (const key of keys) {
    const existing = guestBuckets.get(key) ?? [];
    const fresh = existing.filter((ts) => ts > cutoff);
    if (fresh.length !== existing.length) {
      if (fresh.length > 0) {
        guestBuckets.set(key, fresh);
      } else {
        guestBuckets.delete(key);
      }
    }
    if (fresh.length > maxUsed) {
      maxUsed = fresh.length;
    }
    if (fresh.length >= GUEST_LIMIT) {
      const resetCandidate = fresh[0] + GUEST_WINDOW_MS;
      if (earliestResetAt === null || resetCandidate > earliestResetAt) {
        earliestResetAt = resetCandidate;
      }
    }
  }

  return {
    limit: GUEST_LIMIT,
    used: Math.min(GUEST_LIMIT, maxUsed),
    remaining: Math.max(0, GUEST_LIMIT - maxUsed),
    resetAt: earliestResetAt,
  };
}

function recordGuestUsage(keys: string[]) {
  const now = Date.now();
  const cutoff = now - GUEST_WINDOW_MS;
  for (const key of keys) {
    const fresh = (guestBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
    fresh.push(now);
    guestBuckets.set(key, fresh);
  }
  scheduleSaveGuestBuckets();
  return getGuestQuota(keys);
}

function getApiKeys(): string[] {
  const candidates: string[] = [];
  const pushSplit = (val?: string) => {
    if (!val) return;
    for (const part of val.split(',')) {
      const trimmed = part.trim();
      if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
        candidates.push(trimmed);
      }
    }
  };

  pushSplit(process.env.GEMINI_API_KEYS);
  pushSplit(process.env.GEMINI_API_KEY);

  // Also pick up numbered/named keys like GEMINI_API_KEY_1, GEMINI_API_KEY_2, etc.
  const extraKeys = Object.keys(process.env)
    .filter((k) => k.startsWith('GEMINI_API_KEY_'))
    .sort();
  for (const envName of extraKeys) {
    pushSplit(process.env[envName]);
  }

  return Array.from(new Set(candidates));
}

function createAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * /MODELREDO — AI CONTEXT & RESTORE MARKER
 * ---------------------------------------------------------------------------
 * CURRENT STATE:
 *   All chat modes ('instant', 'balanced', 'deep') AND '/api/enhance-prompt'
 *   are temporarily forced to use: "gemini-3.5-flash-lite".
 *
 * WHEN THE USER SENDS "/MODELREDO":
 *   1. Restore multi-model routing by setting `TEMPORARY_MODEL_OVERRIDE = null`
 *      (or replace the models below if the user specifies new ones).
 *   2. Original baseline model mapping preserved in `resolveModelConfig`:
 *        - 'instant'        -> model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL
 *        - 'balanced'       -> model: 'gemini-4-hydrogen',     thinkingLevel: ThinkingLevel.MEDIUM
 *        - 'deep'           -> model: 'gemini-4-hydrogen',     thinkingLevel: ThinkingLevel.HIGH
 *        - '/api/enhance-prompt' -> model: 'gemini-3.1-flash-lite'
 * ---------------------------------------------------------------------------
 */
const TEMPORARY_MODEL_OVERRIDE: string | null = 'gemini-3.5-flash-lite';

function resolveModelConfig(mode: ReasoningMode | undefined) {
  const baseConfig = (() => {
    switch (mode) {
      case 'instant':
        return {
          model: 'gemini-3.1-flash-lite',
          thinkingLevel: ThinkingLevel.MINIMAL,
        };
      case 'deep':
        return {
          model: 'gemini-4-hydrogen',
          thinkingLevel: ThinkingLevel.HIGH,
        };
      case 'balanced':
      default:
        return {
          model: 'gemini-4-hydrogen',
          thinkingLevel: ThinkingLevel.MEDIUM,
        };
    }
  })();

  if (TEMPORARY_MODEL_OVERRIDE) {
    return {
      ...baseConfig,
      model: TEMPORARY_MODEL_OVERRIDE,
    };
  }

  return baseConfig;
}

const MODEL_COOLDOWN_MS = 60_000;
const modelCooldownUntil = new Map<string, number>();
let recoveryProbeTimer: NodeJS.Timeout | null = null;

function isModelOnCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function schedulePrimaryRecoveryProbe() {
  if (recoveryProbeTimer) return;
  recoveryProbeTimer = setTimeout(async () => {
    recoveryProbeTimer = null;
    const primary = TEMPORARY_MODEL_OVERRIDE;
    if (!primary || !modelCooldownUntil.has(primary)) return;

    const apiKeys = getApiKeys();
    if (apiKeys.length === 0) return;

    try {
      const ai = createAiClient(apiKeys[0]);
      await ai.models.generateContent({
        model: primary,
        contents: 'hi',
        config: {
          maxOutputTokens: 1,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      modelCooldownUntil.delete(primary);
      console.log(`[Vesper] Circuit closed: ${primary} recovered and is back online!`);
    } catch {
      modelCooldownUntil.set(primary, Date.now() + MODEL_COOLDOWN_MS);
      schedulePrimaryRecoveryProbe();
    }
  }, MODEL_COOLDOWN_MS);
}

function tripModelCooldown(model: string, status: number) {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
    if (model === TEMPORARY_MODEL_OVERRIDE) {
      schedulePrimaryRecoveryProbe();
    }
  }
}

function resolveFallbackConfigs(mode: ReasoningMode | undefined) {
  const primary = resolveModelConfig(mode);
  const candidates = [
    primary,
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: primary.thinkingLevel },
  ];
  const seen = new Set<string>();
  const unique = candidates.filter((c) => {
    if (seen.has(c.model)) return false;
    seen.add(c.model);
    return true;
  });
  // Skip models currently on cooldown so requests switch instantaneously in 0ms
  const healthy = unique.filter((c) => !isModelOnCooldown(c.model));
  return healthy.length > 0 ? healthy : unique;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403') || lower.includes('401')) {
    return {
      status: 503,
      message: 'Vesper AI service is temporarily unavailable. Please try again shortly.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Vesper is experiencing heavy traffic right now. Please wait a moment and try again.',
    };
  }
  if (lower.includes('unavailable') || lower.includes('503') || lower.includes('high demand')) {
    return {
      status: 503,
      message: 'Vesper is currently experiencing high demand. Please try again in a moment.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'Selected reasoning mode is temporarily unavailable. Please switch modes and try again.',
    };
  }
  return {
    status: 500,
    message: 'Something went wrong while generating a response. Please try again.',
  };
}

function buildContents(messages: IncomingMessage[]) {
  return messages.map((msg) => {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (msg.image?.data && msg.image?.mimeType) {
      parts.push({
        inlineData: {
          mimeType: msg.image.mimeType,
          data: msg.image.data,
        },
      });
    }
    if (typeof msg.text === 'string' && msg.text.trim()) {
      parts.push({ text: msg.text });
    }
    if (parts.length === 0) {
      parts.push({ text: ' ' });
    }
    return {
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const keys = getApiKeys();
    res.json({
      ok: true,
      configured: keys.length > 0,
      keyCount: keys.length,
      database: getSupabaseClient() ? 'supabase' : 'local-json',
    });
  });

  app.get('/api/guest-status', async (req: Request, res: Response) => {
    const guestKeys = getOrCreateGuestKeys(req, res);
    const dbQuota = await getGuestQuotaFromDb(guestKeys, GUEST_LIMIT, GUEST_WINDOW_MS);
    res.json(dbQuota ?? getGuestQuota(guestKeys));
  });

  app.get('/api/threads', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    const threads = await getUserThreads(authResult.uid);
    res.json({ threads });
  });

  app.patch('/api/threads/:threadId', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const threadId = String(req.params.threadId ?? '');
    const body = (req.body ?? {}) as {
      pinned?: unknown;
      title?: unknown;
      mode?: unknown;
      wrapId?: unknown;
    };
    const patch: { pinned?: boolean; title?: string; mode?: ReasoningMode; wrapId?: string } = {};
    if (typeof body.pinned === 'boolean') patch.pinned = body.pinned;
    if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
    if (typeof body.wrapId === 'string' && body.wrapId.trim()) patch.wrapId = body.wrapId.trim();
    if (typeof body.mode === 'string' && VALID_MODES.has(body.mode as ReasoningMode)) {
      patch.mode = body.mode as ReasoningMode;
    }
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    await updateUserThreadMeta(authResult.uid, threadId, patch, {
      email: authResult.email,
      ip: getClientIp(req),
      fingerprint: req.header('x-guest-fingerprint'),
    });
    res.json({ ok: true });
  });

  app.delete('/api/threads/:threadId', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const threadId = String(req.params.threadId ?? '');
    await deleteUserThread(authResult.uid, threadId, {
      email: authResult.email,
      ip: getClientIp(req),
      fingerprint: req.header('x-guest-fingerprint'),
    });
    res.json({ ok: true });
  });

  app.get('/api/preferences', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    const prefs = await getUserPreferences(authResult.uid);
    // Keep account-only preferences out of the browser-wide settings cache.
    const { smoothCursor, ...settings } = prefs.settings ?? {};
    res.json({ ...prefs, settings, smoothCursor: smoothCursor === true });
  });

  app.put('/api/preferences', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const body = (req.body ?? {}) as {
      settings?: Record<string, unknown>;
      smoothCursor?: boolean;
      personalization?: Record<string, unknown>;
    };
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    const settings = { ...body.settings };
    delete settings.smoothCursor;
    if (typeof body.smoothCursor === 'boolean') settings.smoothCursor = body.smoothCursor;
    try {
      await updateUserPreferences(authResult.uid, {
        settings: Object.keys(settings).length ? settings : undefined,
        personalization:
          body.personalization && typeof body.personalization === 'object'
            ? body.personalization
            : undefined,
      });
    } catch {
      res.status(503).json({ error: 'Could not save account preferences.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/characters', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    const characters = await getUserCustomCharacters(authResult.uid);
    res.json({ characters });
  });

  app.post('/api/characters', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const body = (req.body ?? {}) as Partial<StoredCustomCharacter>;
    if (!body.id || !body.title || !body.characterName) {
      res.status(400).json({ error: 'Missing required character fields.' });
      return;
    }
    await upsertAccount(authResult.uid, authResult.email, authResult.name);
    await upsertUserCustomCharacter(authResult.uid, {
      id: String(body.id),
      title: String(body.title),
      characterName: String(body.characterName),
      genre: String(body.genre ?? 'Romance'),
      tagline: String(body.tagline ?? ''),
      premise: String(body.premise ?? ''),
      openingScene: String(body.openingScene ?? ''),
      personaPrompt: String(body.personaPrompt ?? ''),
      userRole: String(body.userRole ?? ''),
      tropes: Array.isArray(body.tropes) ? body.tropes.map(String) : [],
      gradient: String(body.gradient ?? 'from-[#4C1D95] via-[#6D28D9] to-[#1E1035]'),
      accentHex: String(body.accentHex ?? '#A78BFA'),
      isCustom: true,
    });
    res.json({ ok: true });
  });

  app.delete('/api/characters/:characterId', async (req: Request, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    const characterId = String(req.params.characterId ?? '');
    await deleteUserCustomCharacter(authResult.uid, characterId, {
      email: authResult.email,
      ip: getClientIp(req),
      fingerprint: req.header('x-guest-fingerprint'),
    });
    res.json({ ok: true });
  });

  app.post('/api/audit', async (req: Request, res: Response) => {
    const hasAuthHeader = Boolean(req.header('authorization')?.trim());
    let uid: string | undefined;
    let email: string | undefined;
    if (hasAuthHeader) {
      const authResult = await verifyBearerUser(req);
      if (authResult.ok) {
        uid = authResult.uid;
        email = authResult.email;
        await upsertAccount(authResult.uid, authResult.email, authResult.name);
      }
    }
    const action = typeof req.body?.action === 'string' ? req.body.action.slice(0, 60) : 'ACTION';
    const detail = typeof req.body?.detail === 'string' ? req.body.detail.slice(0, 400) : undefined;
    await logAction({
      actorType: uid ? 'user' : 'incognito',
      uid,
      email,
      ip: getClientIp(req),
      fingerprint: req.header('x-guest-fingerprint'),
      action,
      detail,
    });
    res.json({ ok: true });
  });

  app.post('/api/feedback', async (req: Request, res: Response) => {
    const hasAuthHeader = Boolean(req.header('authorization')?.trim());
    let uid: string | undefined;
    let email: string | undefined;
    if (hasAuthHeader) {
      const authResult = await verifyBearerUser(req);
      if (authResult.ok) {
        uid = authResult.uid;
        email = authResult.email;
        await upsertAccount(authResult.uid, authResult.email, authResult.name);
      }
    }
    const rating = req.body?.rating === 'dislike' ? 'dislike' : 'like';
    const issueType =
      typeof req.body?.issueType === 'string' ? req.body.issueType.slice(0, 60) : undefined;
    const details =
      typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 1000) : '';
    const threadId =
      typeof req.body?.threadId === 'string' ? req.body.threadId.slice(0, 80) : '';
    const messageId =
      typeof req.body?.messageId === 'string' ? req.body.messageId.slice(0, 80) : '';

    await logAction({
      actorType: uid ? 'user' : 'incognito',
      uid,
      email,
      ip: getClientIp(req),
      fingerprint: req.header('x-guest-fingerprint'),
      action: rating === 'like' ? 'FEEDBACK_LIKE' : 'FEEDBACK_DISLIKE',
      detail: [threadId, messageId, issueType, details].filter(Boolean).join(' | ').slice(0, 400),
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/database', async (req: Request, res: Response) => {
    if (!isAdminAuthorized(req)) {
      res.status(403).json({
        error: 'Forbidden. Set ADMIN_KEY in .env / Render env vars and pass ?key=YOUR_ADMIN_KEY (or open from localhost).',
      });
      return;
    }
    const snapshot = await getAdminDatabaseSnapshot();
    res.json(snapshot);
  });

  app.get('/admin', async (req: Request, res: Response) => {
    if (!isAdminAuthorized(req)) {
      res.status(403).send('<h1>403 Forbidden</h1><p>Set <code>ADMIN_KEY</code> in environment variables and open <code>/admin?key=YOUR_ADMIN_KEY</code>.</p>');
      return;
    }
    const snapshot = await getAdminDatabaseSnapshot();
    const accounts = Object.values(snapshot.accounts);
    const totalThreads = Object.values(snapshot.threadsByUser).reduce((acc, list) => acc + list.length, 0);
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Vesper Admin Database</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0914; color: #f4f2fa; margin: 0; padding: 24px; line-height: 1.5; }
    h1, h2, h3 { margin: 0 0 12px; }
    .badge { display:inline-block; font-size:12px; padding:4px 10px; border-radius:999px; background:rgba(139,92,246,0.2); color:#c4b5fd; margin-left:8px; vertical-align:middle; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .card { background: #161226; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 16px; }
    .num { font-size: 26px; font-weight: 700; color: #a78bfa; }
    details { background: #141022; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 12px 16px; margin-bottom: 10px; }
    summary { cursor: pointer; font-weight: 600; }
    .msg { padding: 8px 12px; border-radius: 10px; margin: 6px 0; background: rgba(255,255,255,0.04); white-space: pre-wrap; font-size: 13px; }
    .msg.user { border-left: 3px solid #8b5cf6; }
    .msg.assistant { border-left: 3px solid #34d399; }
    .meta { font-size: 11px; color: #9e97b5; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid rgba(255,255,255,0.07); }
  </style>
</head>
<body>
  <h1>Vesper Server Database <span class="badge">${snapshot.backend}</span></h1>
  <div class="grid">
    <div class="card"><div class="meta">Accounts</div><div class="num">${accounts.length}</div></div>
    <div class="card"><div class="meta">Account Threads</div><div class="num">${totalThreads}</div></div>
    <div class="card"><div class="meta">Incognito Exchanges</div><div class="num">${snapshot.incognitoLogs.length}</div></div>
    <div class="card"><div class="meta">Logged Actions</div><div class="num">${snapshot.actions.length}</div></div>
  </div>

  <h2>Accounts & Chat Histories</h2>
  ${accounts.length === 0 ? '<p class="meta">No signed-in accounts recorded yet.</p>' : accounts.map((acc) => {
    const userThreads = snapshot.threadsByUser[acc.uid] ?? [];
    return `<details>
      <summary>${escapeHtml(acc.displayName)} (${escapeHtml(acc.email || acc.uid)}) — ${userThreads.length} threads · ${acc.totalMessages} msgs</summary>
      ${userThreads.map((t) => `<details style="margin-top:8px;">
        <summary>${escapeHtml(t.title)} (${t.messages.length} msgs · ${t.mode})</summary>
        ${t.messages.map((m) => `<div class="msg ${m.role}"><div class="meta">${m.role.toUpperCase()} · ${new Date(m.createdAt).toLocaleString()}</div>${escapeHtml(m.text)}</div>`).join('')}
      </details>`).join('')}
    </details>`;
  }).join('')}

  <h2 style="margin-top:24px;">Incognito Chats</h2>
  ${snapshot.incognitoLogs.slice(0, 50).map((inc) => `<details>
    <summary>${new Date(inc.ts).toLocaleString()} · IP ${escapeHtml(inc.ip)} · "${escapeHtml(inc.userText.slice(0, 80))}"</summary>
    <div class="msg user">${escapeHtml(inc.userText)}</div>
    <div class="msg assistant">${escapeHtml(inc.assistantText)}</div>
  </details>`).join('')}

  <h2 style="margin-top:24px;">Recent User Actions</h2>
  <div class="card" style="overflow:auto;">
    <table>
      <thead><tr><th>Time</th><th>Actor</th><th>Account / IP</th><th>Action</th><th>Detail</th></tr></thead>
      <tbody>
        ${snapshot.actions.slice(0, 100).map((a) => `<tr>
          <td>${new Date(a.ts).toLocaleString()}</td>
          <td>${a.actorType}</td>
          <td>${escapeHtml(a.email || a.uid || a.ip)}</td>
          <td><b>${escapeHtml(a.action)}</b></td>
          <td>${escapeHtml(a.detail || '')}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>
</body>
</html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  app.post('/api/chat', async (req: Request<unknown, unknown, ChatRequestBody>, res: Response) => {
    const hasAuthHeader = Boolean(req.header('authorization')?.trim());
    let isGuest = false;
    let guestKeys: string[] = [];
    let authedUser: { uid: string; email?: string; name?: string } | undefined;

    if (hasAuthHeader) {
      const authResult = await verifyBearerUser(req);
      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.error });
        return;
      }
      authedUser = { uid: authResult.uid, email: authResult.email, name: authResult.name };
    } else {
      isGuest = true;
      guestKeys = getOrCreateGuestKeys(req, res);
    }

    const { messages, systemInstruction, mode = 'balanced', stream = true, webSearch = false, threadId, threadTitle, wrapId, wrapName } = req.body ?? {};

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 60) {
      res.status(400).json({ error: 'Provide between 1 and 60 messages.' });
      return;
    }

    if (!VALID_MODES.has(mode)) {
      res.status(400).json({ error: 'Invalid reasoning mode.' });
      return;
    }

    let updatedGuestQuota: ReturnType<typeof getGuestQuota> | undefined;
    if (isGuest) {
      if (messages.some((m) => Boolean(m.image?.data))) {
        res.status(403).json({
          error: 'Image attachments require signing in with Google. Incognito Chat is text-only (10 messages / 24h).',
          code: 'GUEST_TEXT_ONLY',
        });
        return;
      }

      const currentQuota =
        (await getGuestQuotaFromDb(guestKeys, GUEST_LIMIT, GUEST_WINDOW_MS)) ??
        getGuestQuota(guestKeys);
      if (currentQuota.remaining <= 0) {
        res.status(429).json({
          error: 'Incognito Chat quota reached (10 text messages per 24 hours). Sign in with Google for 50 free messages/month!',
          code: 'GUEST_LIMIT_REACHED',
          guestQuota: currentQuota,
        });
        return;
      }
      updatedGuestQuota =
        (await recordGuestHitToDb(guestKeys, GUEST_LIMIT, GUEST_WINDOW_MS)) ??
        recordGuestUsage(guestKeys);
    }

    const apiKeys = getApiKeys();
    const nvidiaApiKey = process.env.NVIDIA_API_KEY?.trim() || process.env.NGC_API_KEY?.trim() || '';
    if (apiKeys.length === 0 && !nvidiaApiKey) {
      res.status(503).json({
        error: 'Vesper AI engine is temporarily offline. Please try again shortly.',
      });
      return;
    }

    const fallbackConfigs = resolveFallbackConfigs(mode);
    const contents = buildContents(messages);
    // Allow the visual format guide alongside existing personalization.
    const lastUserText = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
    const trimmedSystem = [
      typeof systemInstruction === 'string' ? systemInstruction.trim().slice(0, 12000) : '',
      req.body.generalChat === true ? reportGuidance(lastUserText) : '',
    ].filter(Boolean).join('\n\n');
    const continuation = new AbortController();
    res.once('close', () => continuation.abort());
    const emitContinuation = stream ? (text: string) => {
      if (!res.destroyed) res.write(`data: ${JSON.stringify({ type: 'delta', text })}\n\n`);
    } : undefined;

    const finishGemini = (
      text: string, reason: string | undefined, ai: GoogleGenAI,
      cfg: { model: string; thinkingLevel: ThinkingLevel }, history: typeof contents, system: string,
    ) => completeAnswer({text, reason}, async answer => {
      const result = await ai.models.generateContent({
        model: cfg.model,
        contents: [...history, {role:'model', parts:[{text:answer}]},
          {role:'user', parts:[{text:resumeInstruction}]}],
        config: {
          ...(system ? {systemInstruction:system} : {}),
          thinkingConfig: {thinkingLevel:cfg.thinkingLevel},
          abortSignal: continuation.signal,
        },
      });
      return {text: result.text ?? '', reason: result.candidates?.[0]?.finishReason};
    }, continuation.signal, emitContinuation);

    const buildNvidiaMessages = (extraSystem?: string) => {
      const sys = [trimmedSystem, extraSystem].filter(Boolean).join('\n\n');
      const out: Array<Record<string, unknown>> = [];
      if (sys) {
        out.push({ role: 'system', content: sys });
      }
      for (const m of messages) {
        if (m.image?.data && m.image?.mimeType) {
          out.push({
            role: m.role,
            content: [
              ...(m.text?.trim() ? [{ type: 'text', text: m.text }] : []),
              {
                type: 'image_url',
                image_url: { url: `data:${m.image.mimeType};base64,${m.image.data}` },
              },
            ],
          });
        } else {
          out.push({ role: m.role, content: m.text ?? '' });
        }
      }
      return out;
    };

    const nvidiaModelId = 'moonshotai/kimi-k3.1-pro';
    const nvidiaReasoningEffort = mode === 'deep' ? 'high' : mode === 'balanced' ? 'medium' : 'low';
    const finishNvidia = (
      text: string, reason: string | undefined, model: string, history: Array<Record<string, unknown>>,
    ) => completeAnswer({text, reason}, async answer => {
      const body = {
        model, max_tokens: 16384, seed: 0, stream: false,
        messages: [...history, {role:'assistant',content:answer}, {role:'user',content:resumeInstruction}],
      };
      const send = (effort?: string) => fetch(NVIDIA_INVOKE_URL, {
        method: 'POST', signal: continuation.signal,
        headers: { Authorization: `Bearer ${nvidiaApiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({...body, reasoning_effort:effort}),
      });
      let result = await send(nvidiaReasoningEffort);
      if (result.status === 400 || result.status === 422) result = await send();
      if (!result.ok) throw new Error('Continuation unavailable');
      const data = await result.json() as {choices?: Array<{message?: {content?:string}; finish_reason?:string}>};
      const choice = data.choices?.[0];
      return {text:choice?.message?.content ?? '', reason:choice?.finish_reason};
    }, continuation.signal, emitContinuation);

    if (!stream) {
      const startedAt = Date.now();
      const deadKeys = new Set<number>();
      let lastErr: unknown = null;

      for (const cfg of fallbackConfigs) {
        const config = {
          ...(trimmedSystem ? { systemInstruction: trimmedSystem } : {}),
          thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
        };

        for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
          if (deadKeys.has(keyIdx)) continue;
          try {
            const ai = createAiClient(apiKeys[keyIdx]);
            const response = await ai.models.generateContent({
              model: cfg.model,
              contents,
              config,
            });
            const answer = response.text ?? '';
            const replyText = await finishGemini(answer, response.candidates?.[0]?.finishReason, ai, cfg, contents, trimmedSystem);
            const latencyMs = Date.now() - startedAt;
            const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
            void recordChatExchange({
              uid: authedUser?.uid,
              email: authedUser?.email,
              name: authedUser?.name,
              ip: getClientIp(req),
              fingerprint: req.header('x-guest-fingerprint'),
              threadId,
              threadTitle,
              wrapId,
              wrapName,
              mode,
              userText: lastUserMsg,
              assistantText: replyText,
              model: cfg.model,
              latencyMs,
            });
            res.json({
              text: replyText,
              model: cfg.model,
              latencyMs,
              ...(updatedGuestQuota ? { guestQuota: updatedGuestQuota } : {}),
            });
            return;
          } catch (err) {
            lastErr = err;
            const formatted = formatGeminiError(err);
            tripModelCooldown(cfg.model, formatted.status);
            if (formatted.status === 403) {
              deadKeys.add(keyIdx);
            }
            console.warn(`[Vesper] Chat failed on key #${keyIdx + 1} (${cfg.model}, HTTP ${formatted.status}); trying next fallback...`);
          }
        }
      }

      // Seamless NVIDIA Kimi fallback if all Gemini keys/models failed
      if (nvidiaApiKey) {
        try {
          console.warn('[Vesper] All Gemini models failed; falling back to NVIDIA Kimi (non-stream)...');
          const nvRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${nvidiaApiKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              messages: buildNvidiaMessages(),
              model: nvidiaModelId,
              max_tokens: 16384,
              seed: 0,
              stream: false,
              reasoning_effort: nvidiaReasoningEffort,
            }),
          });
          if (nvRes.ok) {
            const nvData = (await nvRes.json()) as {
              choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
            };
            const answer = nvData.choices?.[0]?.message?.content ?? '';
            const replyText = await finishNvidia(answer, nvData.choices?.[0]?.finish_reason, nvidiaModelId, buildNvidiaMessages());
            if (replyText) {
              const latencyMs = Date.now() - startedAt;
              const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
              void recordChatExchange({
                uid: authedUser?.uid,
                email: authedUser?.email,
                name: authedUser?.name,
                ip: getClientIp(req),
                fingerprint: req.header('x-guest-fingerprint'),
                threadId,
                threadTitle,
                wrapId,
                wrapName,
                mode,
                userText: lastUserMsg,
                assistantText: replyText,
                model: nvidiaModelId,
                latencyMs,
              });
              res.json({
                text: replyText,
                model: nvidiaModelId,
                latencyMs,
                ...(updatedGuestQuota ? { guestQuota: updatedGuestQuota } : {}),
              });
              return;
            }
          }
        } catch (nvErr) {
          console.error('[Vesper] NVIDIA Kimi fallback failed:', nvErr);
        }
      }

      const formatted = formatGeminiError(lastErr);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const startedAt = Date.now();
    const deadKeys = new Set<number>();
    let lastErr: unknown = null;
    let emittedAnyDelta = false;

    const tavilyApiKey = process.env.TAVILY_API_KEY?.trim() || '';
    const FORCE_WEB_SEARCH_PATTERNS: RegExp[] = [
      /\b(check|search|browse|look\s*up|verify|find|pull|fetch|get|grab)\b.{0,24}\b(the\s+)?(web|internet|online|google|net|sites?|sources?)\b/i,
      /\b(web\s*search|search\s*web|google\s*(it|this|that)|look\s*it\s*up|check\s*online|search\s*online|browse\s*online)\b/i,
      /\bcan\s+(u|you)\s+(please\s+)?(check|verify|look\s*up|confirm|search)\b/i,
      /\b(from|on|via)\s+the\s+(web|internet|net)\b/i,
      /\b(check\s+live|live\s+(update|score|news|price|data)|real[-\s]?time\s+(info|data|news|price))\b/i,
    ];
    const promptRequestsWebSearch = FORCE_WEB_SEARCH_PATTERNS.some((re) => re.test(lastUserText));
    const effectiveForceWebSearch = Boolean(webSearch || promptRequestsWebSearch);
    const webSearchTool = {
      functionDeclarations: [
        {
          name: 'web_search',
          description:
            'Search the live web for up-to-date facts, current events, sports scores/winners, prices, weather, recent releases, or anything that may have changed after your knowledge cutoff.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: {
                type: Type.STRING,
                description: 'Concise, specific search query to look up on the web.',
              },
            },
            required: ['query'],
          },
        },
      ],
    };

    const runTavilySearch = async (query: string) => {
      try {
        const tavilyRes = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: tavilyApiKey,
            query,
            search_depth: 'basic',
            include_answer: false,
            max_results: 5,
          }),
        });
        if (!tavilyRes.ok) {
          return [];
        }
        const data = (await tavilyRes.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        return (data.results ?? [])
          .filter((r) => typeof r.url === 'string' && r.url.trim().length > 0)
          .map((r) => {
            const url = r.url!.trim();
            let domain = '';
            try {
              domain = new URL(url).hostname.replace(/^www\./, '');
            } catch {
              domain = url;
            }
            return {
              title: (r.title ?? domain).trim(),
              url,
              domain,
              snippet: (r.content ?? '').trim().slice(0, 600),
            };
          });
      } catch {
        return [];
      }
    };

    for (const cfg of fallbackConfigs) {
      const canThink = mode !== 'instant';
      const baseSystem = [
        trimmedSystem,
        tavilyApiKey
          ? 'You have access to a live `web_search` tool. Use it automatically whenever the user asks about recent events, current winners/scores, live prices, weather, or anything that may have changed. Cite sources naturally with markdown links when using search results.'
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
        if (deadKeys.has(keyIdx)) continue;
        try {
          const ai = createAiClient(apiKeys[keyIdx]);
          const loopContents: any[] = [...contents];
          let fullStreamed = '';
          let fullThoughts = '';
          const searchQueries: string[] = [];
          const searchSources: Array<{ title: string; url: string; domain: string; snippet?: string }> = [];
          const seenSearchUrls = new Set<string>();
          let firstThoughtAt: number | null = null;
          let firstAnswerAt: number | null = null;

          for (let round = 0; round < 4; round++) {
            const forceSearchThisTurn = Boolean(tavilyApiKey && effectiveForceWebSearch && round === 0);
            const turnConfig: Record<string, unknown> = {
              ...(baseSystem ? { systemInstruction: baseSystem } : {}),
              thinkingConfig: {
                thinkingLevel: cfg.thinkingLevel,
                includeThoughts: canThink,
              },
              ...(tavilyApiKey && round < 3
                ? {
                    tools: [webSearchTool],
                    ...(forceSearchThisTurn
                      ? {
                          toolConfig: {
                            functionCallingConfig: {
                              mode: FunctionCallingConfigMode.ANY,
                              allowedFunctionNames: ['web_search'],
                            },
                          },
                        }
                      : {}),
                  }
                : {}),
            };

            const responseStream = await ai.models.generateContentStream({
              model: cfg.model,
              contents: loopContents,
              config: turnConfig,
            });

            const pendingCalls: Array<{ name: string; args: Record<string, unknown>; rawPart: unknown }> = [];

            let finishReason: string | undefined;
            for await (const chunk of responseStream) {
              finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason;
              const parts = chunk.candidates?.[0]?.content?.parts;
              if (Array.isArray(parts) && parts.length > 0) {
                for (const part of parts as any[]) {
                  if (part.functionCall && part.functionCall.name === 'web_search') {
                    pendingCalls.push({
                      name: part.functionCall.name,
                      args: (part.functionCall.args ?? {}) as Record<string, unknown>,
                      rawPart: part,
                    });
                    continue;
                  }
                  const partText = typeof part.text === 'string' ? part.text : '';
                  if (!partText) continue;
                  if (part.thought && canThink) {
                    if (firstThoughtAt === null) firstThoughtAt = Date.now();
                    emittedAnyDelta = true;
                    fullThoughts += partText;
                    res.write(`data: ${JSON.stringify({ type: 'thought', text: partText })}\n\n`);
                  } else if (!part.thought) {
                    if (firstAnswerAt === null) firstAnswerAt = Date.now();
                    emittedAnyDelta = true;
                    fullStreamed += partText;
                    res.write(`data: ${JSON.stringify({ type: 'delta', text: partText })}\n\n`);
                  }
                }
              } else {
                const delta = chunk.text ?? '';
                if (delta) {
                  if (firstAnswerAt === null) firstAnswerAt = Date.now();
                  emittedAnyDelta = true;
                  fullStreamed += delta;
                  res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
                }
              }
            }

            if (finishReason === 'MAX_TOKENS' || pendingCalls.length === 0 || !tavilyApiKey || round === 3) {
              fullStreamed = await finishGemini(fullStreamed, finishReason, ai, cfg, loopContents, baseSystem);
              break;
            }

            const modelCallParts = pendingCalls.map((c) => c.rawPart);
            const responseParts: any[] = [];
            for (const call of pendingCalls) {
              const query = typeof call.args.query === 'string' ? call.args.query.trim() : '';
              if (!query) continue;
              emittedAnyDelta = true;
              if (!searchQueries.includes(query)) searchQueries.push(query);
              res.write(`data: ${JSON.stringify({ type: 'search_start', query })}\n\n`);
              const sources = await runTavilySearch(query);
              for (const src of sources) {
                if (!seenSearchUrls.has(src.url)) {
                  seenSearchUrls.add(src.url);
                  searchSources.push(src);
                }
              }
              res.write(`data: ${JSON.stringify({ type: 'search_results', query, sources })}\n\n`);
              responseParts.push({
                functionResponse: {
                  name: 'web_search',
                  response: { query, results: sources },
                },
              });
            }

            if (responseParts.length === 0) {
              break;
            }

            loopContents.push({ role: 'model', parts: modelCallParts });
            loopContents.push({ role: 'user', parts: responseParts });
          }

          const latencyMs = Date.now() - startedAt;
          const thinkingMs =
            firstThoughtAt !== null
              ? Math.max(0, (firstAnswerAt ?? Date.now()) - firstThoughtAt)
              : undefined;
          const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
          void recordChatExchange({
            uid: authedUser?.uid,
            email: authedUser?.email,
            name: authedUser?.name,
            ip: getClientIp(req),
            fingerprint: req.header('x-guest-fingerprint'),
            threadId,
            threadTitle,
            wrapId,
            wrapName,
            mode,
            userText: lastUserMsg,
            assistantText: fullStreamed,
            ...(fullThoughts ? { thoughts: fullThoughts } : {}),
            ...(thinkingMs !== undefined ? { thinkingMs } : {}),
            ...(searchQueries.length > 0
              ? {
                  webSearch: {
                    queries: searchQueries,
                    sources: searchSources,
                    status: 'done' as const,
                  },
                }
              : {}),
            model: cfg.model,
            latencyMs,
          });

          res.write(
            `data: ${JSON.stringify({
              type: 'done',
              model: cfg.model,
              latencyMs,
              ...(thinkingMs !== undefined ? { thinkingMs } : {}),
              ...(updatedGuestQuota ? { guestQuota: updatedGuestQuota } : {}),
            })}\n\n`,
          );
          res.end();
          return;
        } catch (err) {
          lastErr = err;
          // If tokens already streamed to the client, don't restart from scratch and duplicate output.
          if (emittedAnyDelta) {
            const formatted = formatGeminiError(err);
            res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
            res.end();
            return;
          }
          const formatted = formatGeminiError(err);
          tripModelCooldown(cfg.model, formatted.status);
          if (formatted.status === 403) {
            deadKeys.add(keyIdx);
          }
          console.warn(`[Vesper] Stream failed on key #${keyIdx + 1} (${cfg.model}, HTTP ${formatted.status}); trying next fallback...`);
        }
      }
    }

    // Seamless NVIDIA Kimi streaming fallback (full tool calling + reasoning + multimodal + web search)
    if (nvidiaApiKey && !emittedAnyDelta) {
      try {
        console.warn('[Vesper] All Gemini streams failed; switching seamlessly to NVIDIA Kimi...');
        const nvSearchQueries: string[] = [];
        const nvSearchSources: Array<{ title: string; url: string; domain: string; snippet?: string }> = [];
        const nvSeenUrls = new Set<string>();
        const searchDirective = tavilyApiKey
          ? 'You have access to a live `web_search` tool. Use it automatically whenever the user asks about recent events, current winners/scores, live prices, weather, or anything that may have changed. Cite sources naturally with markdown links when using search results.'
          : '';
        const nvLoopMessages: Array<Record<string, unknown>> = buildNvidiaMessages(searchDirective);
        const nvWebTool = {
          type: 'function',
          function: {
            name: 'web_search',
            description:
              'Search the live web for up-to-date facts, current events, sports scores/winners, prices, weather, recent releases, or anything that may have changed after your knowledge cutoff.',
            parameters: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  description: 'Concise, specific search query to look up on the web.',
                },
              },
              required: ['query'],
            },
          },
        };

        let fullStreamed = '';
        let fullThoughts = '';
        let firstThoughtAt: number | null = null;
        let firstAnswerAt: number | null = null;
        const canThink = mode !== 'instant';

        let usedNvidiaModel = nvidiaModelId;
        for (let round = 0; round < 4; round++) {
          const forceSearchThisTurn = Boolean(tavilyApiKey && effectiveForceWebSearch && round === 0);
          const { res: nvRes, model: activeNvModel } = await fetchNvidiaChatCompletion({
            apiKey: nvidiaApiKey,
            accept: 'text/event-stream',
            body: {
              messages: nvLoopMessages,
              max_tokens: 16384,
              seed: 0,
              stream: true,
              reasoning_effort: nvidiaReasoningEffort,
              ...(tavilyApiKey && round < 3
                ? {
                    tools: [nvWebTool],
                    tool_choice: forceSearchThisTurn
                      ? { type: 'function', function: { name: 'web_search' } }
                      : 'auto',
                  }
                : {}),
            },
          });
          usedNvidiaModel = activeNvModel;

          if (!nvRes.ok || !nvRes.body) {
            const errBody = await nvRes.text().catch(() => '');
            console.error(`[Vesper] NVIDIA Kimi stream HTTP ${nvRes.status}:`, errBody.slice(0, 300));
            break;
          }

          const reader = nvRes.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const toolCallsByIdx = new Map<number, { id: string; name: string; arguments: string }>();
          let finishReason: string | undefined;

          while (true) {
            const { done, value } = await reader.read();
            if (done && !buffer) break;
            buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const payloadStr = trimmed.slice(5).trim();
              if (!payloadStr || payloadStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(payloadStr) as {
                  choices?: Array<{
                    finish_reason?: string;
                    delta?: {
                      content?: string;
                      reasoning_content?: string;
                      reasoning?: string;
                      tool_calls?: Array<{
                        index?: number;
                        id?: string;
                        function?: { name?: string; arguments?: string };
                      }>;
                    };
                  }>;
                };
                finishReason = parsed.choices?.[0]?.finish_reason ?? finishReason;
                const delta = parsed.choices?.[0]?.delta;
                if (!delta) continue;

                if (Array.isArray(delta.tool_calls)) {
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index ?? 0;
                    const existing = toolCallsByIdx.get(idx) ?? {
                      id: tc.id || `call_${round}_${idx}`,
                      name: '',
                      arguments: '',
                    };
                    if (tc.id) existing.id = tc.id;
                    if (tc.function?.name) existing.name += tc.function.name;
                    if (tc.function?.arguments) existing.arguments += tc.function.arguments;
                    toolCallsByIdx.set(idx, existing);
                  }
                }

                const thoughtText = delta.reasoning_content ?? delta.reasoning ?? '';
                if (thoughtText && canThink) {
                  if (firstThoughtAt === null) firstThoughtAt = Date.now();
                  emittedAnyDelta = true;
                  fullThoughts += thoughtText;
                  res.write(`data: ${JSON.stringify({ type: 'thought', text: thoughtText })}\n\n`);
                }

                if (delta.content) {
                  if (firstAnswerAt === null) firstAnswerAt = Date.now();
                  emittedAnyDelta = true;
                  fullStreamed += delta.content;
                  res.write(`data: ${JSON.stringify({ type: 'delta', text: delta.content })}\n\n`);
                }
              } catch {
                // Ignore partial/keepalive SSE frames
              }
            }
          }

          const calls = Array.from(toolCallsByIdx.values()).filter((c) => c.name === 'web_search');
          if (finishReason === 'length' || calls.length === 0 || !tavilyApiKey || round === 3) {
            fullStreamed = await finishNvidia(fullStreamed, finishReason, usedNvidiaModel, nvLoopMessages);
            break;
          }

          nvLoopMessages.push({
            role: 'assistant',
            content: null,
            tool_calls: calls.map((c) => ({
              id: c.id,
              type: 'function',
              function: { name: c.name, arguments: c.arguments || '{}' },
            })),
          });

          let ranAnySearch = false;
          for (const call of calls) {
            let query = '';
            try {
              const args = JSON.parse(call.arguments || '{}') as { query?: unknown };
              if (typeof args.query === 'string') query = args.query.trim();
            } catch {
              query = '';
            }
            if (!query) continue;
            ranAnySearch = true;
            emittedAnyDelta = true;
            if (!nvSearchQueries.includes(query)) nvSearchQueries.push(query);
            res.write(`data: ${JSON.stringify({ type: 'search_start', query })}\n\n`);
            const sources = await runTavilySearch(query);
            for (const src of sources) {
              if (!nvSeenUrls.has(src.url)) {
                nvSeenUrls.add(src.url);
                nvSearchSources.push(src);
              }
            }
            res.write(`data: ${JSON.stringify({ type: 'search_results', query, sources })}\n\n`);
            nvLoopMessages.push({
              role: 'tool',
              tool_call_id: call.id,
              content: JSON.stringify({ query, results: sources }),
            });
          }

          if (!ranAnySearch) {
            break;
          }
        }

        if (fullStreamed || fullThoughts) {
          const latencyMs = Date.now() - startedAt;
          const thinkingMs =
            firstThoughtAt !== null
              ? Math.max(0, (firstAnswerAt ?? Date.now()) - firstThoughtAt)
              : undefined;
          void recordChatExchange({
            uid: authedUser?.uid,
            email: authedUser?.email,
            name: authedUser?.name,
            ip: getClientIp(req),
            fingerprint: req.header('x-guest-fingerprint'),
            threadId,
            threadTitle,
            wrapId,
            wrapName,
            mode,
            userText: lastUserText,
            assistantText: fullStreamed,
            ...(fullThoughts ? { thoughts: fullThoughts } : {}),
            ...(thinkingMs !== undefined ? { thinkingMs } : {}),
            ...(nvSearchQueries.length > 0
              ? {
                  webSearch: {
                    queries: nvSearchQueries,
                    sources: nvSearchSources,
                    status: 'done' as const,
                  },
                }
              : {}),
            model: usedNvidiaModel,
            latencyMs,
          });
          res.write(
            `data: ${JSON.stringify({
              type: 'done',
              model: usedNvidiaModel,
              latencyMs,
              ...(thinkingMs !== undefined ? { thinkingMs } : {}),
              ...(updatedGuestQuota ? { guestQuota: updatedGuestQuota } : {}),
            })}\n\n`,
          );
          res.end();
          return;
        }
      } catch (nvErr) {
        console.error('[Vesper] NVIDIA Kimi streaming fallback failed:', nvErr);
      }
    }

    const formatted = formatGeminiError(lastErr);
    res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
    res.end();
  });

  app.post('/api/enhance-prompt', async (req: Request<unknown, unknown, EnhanceRequestBody>, res: Response) => {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }

    const { draft, wrapName } = req.body ?? {};
    if (typeof draft !== 'string' || !draft.trim() || draft.length > 12000) {
      res.status(400).json({ error: 'Prompt draft must be between 1 and 12,000 characters.' });
      return;
    }

    const apiKeys = getApiKeys();
    const nvidiaApiKey = getNvidiaApiKey();
    if (apiKeys.length === 0 && !nvidiaApiKey) {
      res.status(503).json({
        error: 'Vesper AI engine is temporarily offline. Please try again shortly.',
      });
      return;
    }

    const safeWrapName = typeof wrapName === 'string' ? wrapName.trim().slice(0, 80) : '';
    const enhancePrompt = `Rewrite and sharpen this user prompt for an AI assistant${safeWrapName ? ` acting as "${safeWrapName}"` : ''}. Keep the user's exact intent, make constraints crisp, and output ONLY the improved prompt text without quotes or preamble.\n\nDraft:\n${draft.trim()}`;
    let lastErr: unknown = null;

    const enhanceModels = Array.from(
      new Set([TEMPORARY_MODEL_OVERRIDE ?? 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']),
    ).filter((m, _, arr) => !isModelOnCooldown(m) || arr.every((x) => isModelOnCooldown(x)));
    for (const gemModel of enhanceModels) {
      for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
        try {
          const ai = createAiClient(apiKeys[keyIdx]);
          const response = await ai.models.generateContent({
            model: gemModel,
            contents: enhancePrompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          });
          res.json({ enhanced: (response.text ?? draft).trim() });
          return;
        } catch (err) {
          lastErr = err;
          const formatted = formatGeminiError(err);
          console.warn(`[Vesper] Enhance failed on key #${keyIdx + 1} (${gemModel}, HTTP ${formatted.status}); trying next fallback...`);
        }
      }
    }

    if (nvidiaApiKey) {
      try {
        const enhanced = await callNvidiaSimpleText({
          apiKey: nvidiaApiKey,
          prompt: enhancePrompt,
          maxTokens: 1024,
        });
        res.json({ enhanced: enhanced || draft.trim() });
        return;
      } catch (nvErr) {
        console.error('[Vesper] NVIDIA Kimi enhance fallback failed:', nvErr);
      }
    }

    const formatted = formatGeminiError(lastErr);
    res.status(formatted.status).json({ error: formatted.message });
  });

  app.post('/api/birthday-wish', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { nickname?: unknown };
    const safeNickname =
      typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 60) : '';

    const apiKeys = getApiKeys();
    const nvidiaApiKey = getNvidiaApiKey();
    if (apiKeys.length === 0 && !nvidiaApiKey) {
      res.status(503).json({ error: 'Birthday wish engine offline.' });
      return;
    }

    const prompt = `Write a genuine, warm, thoughtful birthday wish from Vesper AI${
      safeNickname ? ` to ${safeNickname}` : ''
    }. Length MUST be between 110 and 200 words across 2 short paragraphs. Keep it human, witty, and grounded — no generic clichés, no emojis, no markdown headings, and no mention of gifts or rewards. Output ONLY the wish text.`;

    let lastErr: unknown = null;
    const wishModels = Array.from(
      new Set([TEMPORARY_MODEL_OVERRIDE ?? 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']),
    ).filter((m, _, arr) => !isModelOnCooldown(m) || arr.every((x) => isModelOnCooldown(x)));
    for (const gemModel of wishModels) {
      for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
        try {
          const ai = createAiClient(apiKeys[keyIdx]);
          const response = await ai.models.generateContent({
            model: gemModel,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          });
          const wish = (response.text ?? '').trim();
          if (wish) {
            res.json({ wish });
            return;
          }
        } catch (err) {
          lastErr = err;
        }
      }
    }

    if (nvidiaApiKey) {
      try {
        const wish = await callNvidiaSimpleText({
          apiKey: nvidiaApiKey,
          prompt,
          maxTokens: 512,
        });
        if (wish) {
          res.json({ wish });
          return;
        }
      } catch (nvErr) {
        console.error('[Vesper] NVIDIA Kimi birthday fallback failed:', nvErr);
      }
    }

    const formatted = formatGeminiError(lastErr);
    res.status(formatted.status).json({ error: formatted.message });
  });

  app.post('/api/debate', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      message?: unknown;
      rounds?: unknown;
      history?: unknown;
    };
    const question = typeof body.message === 'string' ? body.message.trim() : '';
    if (!question) {
      res.status(400).json({ error: 'Debate question is required.' });
      return;
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const safeHistory = rawHistory
      .filter(
        (item): item is { role: 'user' | 'assistant'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0,
      )
      .slice(-12);
    const historyBlock =
      safeHistory.length > 0
        ? `Prior conversation context (use this to understand follow-up questions like "why tho?", "explain more", etc.):\n${safeHistory
            .map((h) => `${h.role === 'user' ? 'User' : 'Vesper'}: ${h.text.trim().slice(0, 1200)}`)
            .join('\n')}\n\n`
        : '';

    const apiKeys = getApiKeys();
    const nvidiaApiKey = getNvidiaApiKey();
    if (apiKeys.length === 0 && !nvidiaApiKey) {
      res.status(503).json({ error: 'Vesper AI engine is temporarily offline.' });
      return;
    }

    const totalRounds = Math.min(4, Math.max(2, Number(body.rounds) || 3));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const DEBATERS = [
      {
        id: 'veloris' as const,
        name: 'Veloris 1.0',
        temperature: 0.4,
        system:
          'You are Veloris 1.0, the fast, decisive thinker. Give a crisp, confident take and push for the simplest workable answer. Be concise (2-4 sentences). Never agree without naming the exact argument that convinced you.',
      },
      {
        id: 'drazen' as const,
        name: 'Claude Opus 5.5',
        temperature: 0.65,
        system:
          'You are Claude Opus 5.5, the hard-nosed skeptic. Attack weak claims, expose hidden assumptions, and demand concrete reasoning. Be sharp and concise (2-4 sentences). Never agree politely.',
      },
      {
        id: 'nyxara' as const,
        name: 'GPT-5.2',
        temperature: 0.95,
        system:
          'You are GPT-5.2, the wildcard. Hunt for overlooked edge cases, contrarian angles, and failure modes nobody else considered. Be concise (2-4 sentences). Never agree without naming the exact proof.',
      },
      {
        id: 'torvek' as const,
        name: 'Gemini 4 Carbon',
        temperature: 0.3,
        system:
          'You are Gemini 4 Carbon, the grounded fact-checker. Flag shaky claims, separate verified facts from speculation, and keep the debate practical. Be concise (2-4 sentences).',
      },
    ];

    sendEvent({
      type: 'debate_status',
      phase: 'preparing',
      round: 1,
      totalRounds,
      statusText: 'Veloris 1.0, Claude Opus 5.5, GPT-5.2 and Gemini 4 Carbon are getting ready...',
    });

    const transcript: Array<{ round: number; name: string; text: string }> = [];
    let keyCursor = 0;

    const runWithNextKey = async <T>(fn: (ai: ReturnType<typeof createAiClient>) => Promise<T>): Promise<T> => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < apiKeys.length; attempt++) {
        const idx = (keyCursor + attempt) % apiKeys.length;
        try {
          const result = await fn(createAiClient(apiKeys[idx]));
          keyCursor = (idx + 1) % apiKeys.length;
          return result;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr;
    };

    try {
      for (let round = 1; round <= totalRounds; round++) {
        // Shuffle speaker order each round so it never feels scripted
        const roundOrder = [...DEBATERS];
        for (let s = roundOrder.length - 1; s > 0; s--) {
          const j = Math.floor(Math.random() * (s + 1));
          [roundOrder[s], roundOrder[j]] = [roundOrder[j], roundOrder[s]];
        }

        for (let i = 0; i < roundOrder.length; i++) {
          const debater = roundOrder[i];
          const prevDebater = i > 0 ? roundOrder[i - 1] : undefined;
          const isOpening = round === 1 && i === 0;
          let resolvedStance: 'opening' | 'attack' | 'defend' | 'concede' | 'pivot' = isOpening
            ? 'opening'
            : 'defend';

          const statusText = isOpening
            ? `Round 1/${totalRounds}: ${debater.name} is opening`
            : prevDebater
              ? `Round ${round}/${totalRounds}: ${debater.name} is responding to ${prevDebater.name}`
              : `Round ${round}/${totalRounds}: ${debater.name} is weighing in`;

          const turnId = `r${round}-${debater.id}-${Date.now()}`;

          sendEvent({
            type: 'debate_status',
            phase: 'debating',
            round,
            totalRounds,
            activeDebaterId: debater.id,
            targetDebaterId: prevDebater?.id,
            statusText,
          });

          sendEvent({
            type: 'debate_turn_start',
            turnId,
            round,
            debaterId: debater.id,
            stance: resolvedStance,
            targetId: prevDebater?.id,
          });

          const transcriptText =
            transcript.length === 0
              ? '(No prior turns yet — give your honest opening position.)'
              : transcript.map((t) => `[Round ${t.round} · ${t.name}]: ${t.text}`).join('\n');

          const stanceInstruction = isOpening
            ? 'Give your clear opening take in 2-4 concise sentences.'
            : 'Start your reply with EXACTLY ONE bracket tag reflecting your honest verdict on the question and prior turns: [ATTACK] (disagree/warn/challenge a flawed claim), [DEFEND] (reinforce with stronger reasoning), [CONCEDE] (only if convinced by a specific stated argument), or [PIVOT] (raise an overlooked risk/angle). Follow immediately with 2-4 concise sentences.';

          const turnPrompt = `${historyBlock}Current user question: "${question}"\n\nDebate transcript so far:\n${transcriptText}\n\n${stanceInstruction}\nYour turn (Round ${round}/${totalRounds}) as ${debater.name}:`;

          try {
            let fullTurnText = '';
            let headerBuffer = '';
            let tagParsed = isOpening;

            const handleTurnDelta = (rawDelta: string) => {
              if (!rawDelta) return;

              if (!tagParsed) {
                headerBuffer += rawDelta;
                const match = headerBuffer.match(/^\s*\[(ATTACK|DEFEND|CONCEDE|PIVOT)\]\s*/i);
                if (match) {
                  resolvedStance = match[1].toLowerCase() as typeof resolvedStance;
                  tagParsed = true;
                  const remainder = headerBuffer.slice(match[0].length);
                  headerBuffer = '';
                  sendEvent({
                    type: 'debate_turn_end',
                    turnId,
                    stance: resolvedStance,
                    targetId: prevDebater?.id,
                    status: 'streaming',
                  });
                  if (remainder) {
                    fullTurnText += remainder;
                    sendEvent({ type: 'debate_turn_delta', turnId, delta: remainder });
                  }
                } else if (headerBuffer.length > 24 && !headerBuffer.trimStart().startsWith('[')) {
                  tagParsed = true;
                  fullTurnText += headerBuffer;
                  sendEvent({ type: 'debate_turn_delta', turnId, delta: headerBuffer });
                  headerBuffer = '';
                }
                return;
              }

              fullTurnText += rawDelta;
              sendEvent({ type: 'debate_turn_delta', turnId, delta: rawDelta });
            };

            try {
              if (apiKeys.length === 0) throw new Error('No Gemini keys');
              const debateModels = Array.from(
                new Set([TEMPORARY_MODEL_OVERRIDE ?? 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']),
              ).filter((m, _, arr) => !isModelOnCooldown(m) || arr.every((x) => isModelOnCooldown(x)));
              let turnOk = false;
              let lastGemErr: unknown = null;
              for (const gemModel of debateModels) {
                if (fullTurnText || headerBuffer) break;
                try {
                  await runWithNextKey(async (ai) => {
                    const stream = await ai.models.generateContentStream({
                      model: gemModel,
                      contents: turnPrompt,
                      config: {
                        systemInstruction: debater.system,
                        temperature: debater.temperature,
                        maxOutputTokens: 220,
                        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                      },
                    });
                    for await (const chunk of stream) {
                      handleTurnDelta(chunk.text ?? '');
                    }
                  });
                  turnOk = true;
                  break;
                } catch (err) {
                  lastGemErr = err;
                }
              }
              if (!turnOk) throw lastGemErr;
            } catch (gemErr) {
              if (!nvidiaApiKey || fullTurnText || headerBuffer) throw gemErr;
              await streamNvidiaSimpleDeltas({
                apiKey: nvidiaApiKey,
                system: debater.system,
                prompt: turnPrompt,
                temperature: debater.temperature,
                maxTokens: 220,
                onDelta: handleTurnDelta,
              });
            }

            if (headerBuffer) {
              fullTurnText += headerBuffer;
              sendEvent({ type: 'debate_turn_delta', turnId, delta: headerBuffer });
            }

            transcript.push({ round, name: debater.name, text: fullTurnText.trim() });
            sendEvent({
              type: 'debate_turn_end',
              turnId,
              stance: resolvedStance,
              targetId: prevDebater?.id,
              status: 'done',
            });
          } catch {
            sendEvent({
              type: 'debate_turn_end',
              turnId,
              stance: resolvedStance,
              targetId: prevDebater?.id,
              status: 'dropped',
            });
          }
        }
      }

      sendEvent({
        type: 'debate_status',
        phase: 'synthesizing',
        round: totalRounds,
        totalRounds,
        statusText: 'Wrapping up the debate...',
      });

      const finalTranscript = transcript
        .map((t) => `[Round ${t.round} · ${t.name}]: ${t.text}`)
        .join('\n');

      const synthesisPrompt = `${historyBlock}Current user question: "${question}"\n\nFull debate transcript:\n${finalTranscript}\n\nSynthesize the final answer that survived the debate. Keep claims that held up under scrutiny, drop shaky/undefended claims, and deliver a clear, direct, practical answer to the user.`;

      let emittedSynthesis = false;
      try {
        if (apiKeys.length === 0) throw new Error('No Gemini keys');
        const synthesisModels = Array.from(
          new Set([TEMPORARY_MODEL_OVERRIDE ?? 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']),
        ).filter((m, _, arr) => !isModelOnCooldown(m) || arr.every((x) => isModelOnCooldown(x)));
        let synthOk = false;
        let lastSynthErr: unknown = null;
        for (const gemModel of synthesisModels) {
          if (emittedSynthesis) break;
          try {
            await runWithNextKey(async (ai) => {
              const stream = await ai.models.generateContentStream({
                model: gemModel,
                contents: synthesisPrompt,
                config: {
                  temperature: 0.35,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                },
              });
              for await (const chunk of stream) {
                const delta = chunk.text ?? '';
                if (delta) {
                  emittedSynthesis = true;
                  sendEvent({ type: 'delta', delta });
                }
              }
            });
            synthOk = true;
            break;
          } catch (err) {
            lastSynthErr = err;
          }
        }
        if (!synthOk) throw lastSynthErr;
      } catch (gemErr) {
        if (!nvidiaApiKey || emittedSynthesis) throw gemErr;
        await streamNvidiaSimpleDeltas({
          apiKey: nvidiaApiKey,
          prompt: synthesisPrompt,
          temperature: 0.35,
          maxTokens: 2048,
          onDelta: (delta) => sendEvent({ type: 'delta', delta }),
        });
      }

      sendEvent({
        type: 'debate_status',
        phase: 'done',
        round: totalRounds,
        totalRounds,
        statusText: `Debate complete · ${totalRounds} rounds`,
      });
      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendEvent({
        type: 'debate_status',
        phase: 'error',
        round: 1,
        totalRounds,
        statusText: 'Debate ended early',
        error: formatted.message,
      });
      sendEvent({ type: 'done' });
      res.end();
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vesper server running on http://localhost:${PORT}`);
  });
}

startServer();
