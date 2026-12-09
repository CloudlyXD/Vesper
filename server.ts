import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

import { getApp, getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ReasoningMode = 'instant' | 'balanced' | 'deep';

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
): Promise<{ ok: true; uid: string } | { ok: false; status: number; error: string }> {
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
    return { ok: true, uid: decoded.uid };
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
  messages?: IncomingMessage[];
  systemInstruction?: string;
  mode?: ReasoningMode;
  stream?: boolean;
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

function resolveFallbackConfigs(mode: ReasoningMode | undefined) {
  const primary = resolveModelConfig(mode);
  const instant = resolveModelConfig('instant');
  if (primary.model === instant.model) {
    return [primary];
  }
  return [primary, instant];
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403') || lower.includes('401')) {
    return {
      status: 403,
      message: 'API key is invalid or missing permissions. Check your GEMINI_API_KEY / GEMINI_API_KEYS in .env.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached across all configured API keys. Please wait a moment or add another key.',
    };
  }
  if (lower.includes('unavailable') || lower.includes('503') || lower.includes('high demand')) {
    return {
      status: 503,
      message: 'Gemini models are temporarily experiencing high demand across all fallback keys/modes. Please try again in a moment.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'Requested Gemini model was not found. Please switch reasoning mode and try again.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Unexpected error communicating with Gemini.',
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
    res.json({ ok: true, configured: keys.length > 0, keyCount: keys.length });
  });

  app.get('/api/guest-status', (req: Request, res: Response) => {
    const guestKeys = getOrCreateGuestKeys(req, res);
    res.json(getGuestQuota(guestKeys));
  });

  app.post('/api/chat', async (req: Request<unknown, unknown, ChatRequestBody>, res: Response) => {
    const hasAuthHeader = Boolean(req.header('authorization')?.trim());
    let isGuest = false;
    let guestKeys: string[] = [];

    if (hasAuthHeader) {
      const authResult = await verifyBearerUser(req);
      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.error });
        return;
      }
    } else {
      isGuest = true;
      guestKeys = getOrCreateGuestKeys(req, res);
    }

    const { messages, systemInstruction, mode = 'balanced', stream = true } = req.body ?? {};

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

      const currentQuota = getGuestQuota(guestKeys);
      if (currentQuota.remaining <= 0) {
        res.status(429).json({
          error: 'Incognito Chat quota reached (10 text messages per 24 hours). Sign in with Google for 50 free messages/month!',
          code: 'GUEST_LIMIT_REACHED',
          guestQuota: currentQuota,
        });
        return;
      }
      updatedGuestQuota = recordGuestUsage(guestKeys);
    }

    const apiKeys = getApiKeys();
    if (apiKeys.length === 0) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it (or GEMINI_API_KEYS) in .env to run live AI responses.',
      });
      return;
    }

    const fallbackConfigs = resolveFallbackConfigs(mode);
    const contents = buildContents(messages);
    const trimmedSystem = typeof systemInstruction === 'string' ? systemInstruction.trim().slice(0, 4000) : '';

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
            res.json({
              text: response.text ?? '',
              model: cfg.model,
              latencyMs: Date.now() - startedAt,
              ...(updatedGuestQuota ? { guestQuota: updatedGuestQuota } : {}),
            });
            return;
          } catch (err) {
            lastErr = err;
            const formatted = formatGeminiError(err);
            if (formatted.status === 403) {
              deadKeys.add(keyIdx);
            }
            console.warn(`[Vesper] Chat failed on key #${keyIdx + 1} (${cfg.model}, HTTP ${formatted.status}); trying next fallback...`);
          }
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

    for (const cfg of fallbackConfigs) {
      const config = {
        ...(trimmedSystem ? { systemInstruction: trimmedSystem } : {}),
        thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
      };

      for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
        if (deadKeys.has(keyIdx)) continue;
        try {
          const ai = createAiClient(apiKeys[keyIdx]);
          const responseStream = await ai.models.generateContentStream({
            model: cfg.model,
            contents,
            config,
          });

          for await (const chunk of responseStream) {
            const delta = chunk.text ?? '';
            if (delta) {
              emittedAnyDelta = true;
              res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
            }
          }

          res.write(
            `data: ${JSON.stringify({
              type: 'done',
              model: cfg.model,
              latencyMs: Date.now() - startedAt,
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
          if (formatted.status === 403) {
            deadKeys.add(keyIdx);
          }
          console.warn(`[Vesper] Stream failed on key #${keyIdx + 1} (${cfg.model}, HTTP ${formatted.status}); trying next fallback...`);
        }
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
    if (apiKeys.length === 0) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it (or GEMINI_API_KEYS) in .env to enhance prompts.',
      });
      return;
    }

    const safeWrapName = typeof wrapName === 'string' ? wrapName.trim().slice(0, 80) : '';
    let lastErr: unknown = null;

    for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
      try {
        const ai = createAiClient(apiKeys[keyIdx]);
        const response = await ai.models.generateContent({
          model: TEMPORARY_MODEL_OVERRIDE ?? 'gemini-3.1-flash-lite',
          contents: `Rewrite and sharpen this user prompt for an AI assistant${safeWrapName ? ` acting as "${safeWrapName}"` : ''}. Keep the user's exact intent, make constraints crisp, and output ONLY the improved prompt text without quotes or preamble.\n\nDraft:\n${draft.trim()}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        });
        res.json({ enhanced: (response.text ?? draft).trim() });
        return;
      } catch (err) {
        lastErr = err;
        const formatted = formatGeminiError(err);
        console.warn(`[Vesper] Enhance failed on key #${keyIdx + 1} (HTTP ${formatted.status}); trying next key...`);
      }
    }

    const formatted = formatGeminiError(lastErr);
    res.status(formatted.status).json({ error: formatted.message });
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
