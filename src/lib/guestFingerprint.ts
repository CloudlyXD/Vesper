export interface GuestQuotaStatus {
  limit: number;
  used: number;
  remaining: number;
  resetAt: number | null;
}

const DEFAULT_GUEST_QUOTA: GuestQuotaStatus = {
  limit: 10,
  used: 0,
  remaining: 10,
  resetAt: null,
};

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

let cachedFingerprint: string | null = null;

export function getBrowserFingerprint(): string {
  if (cachedFingerprint) return cachedFingerprint;
  if (typeof window === 'undefined') return 'ssr_guest';

  const parts = [
    navigator.userAgent || '',
    navigator.language || '',
    navigator.platform || '',
    String(navigator.hardwareConcurrency || ''),
    String(screen?.width || ''),
    String(screen?.height || ''),
    String(screen?.colorDepth || ''),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  ];

  const h1 = fnv1aHash(parts.join('|'));
  const h2 = fnv1aHash(parts.slice().reverse().join('|'));
  cachedFingerprint = `${h1}${h2}`.slice(0, 32);
  return cachedFingerprint;
}

export async function fetchGuestStatus(): Promise<GuestQuotaStatus> {
  try {
    const res = await fetch('/api/guest-status', {
      headers: {
        'X-Guest-Fingerprint': getBrowserFingerprint(),
      },
      credentials: 'same-origin',
    });
    if (!res.ok) return DEFAULT_GUEST_QUOTA;
    const data = (await res.json()) as Partial<GuestQuotaStatus>;
    return {
      limit: typeof data.limit === 'number' ? data.limit : 10,
      used: typeof data.used === 'number' ? data.used : 0,
      remaining: typeof data.remaining === 'number' ? data.remaining : 10,
      resetAt: typeof data.resetAt === 'number' ? data.resetAt : null,
    };
  } catch {
    return DEFAULT_GUEST_QUOTA;
  }
}
