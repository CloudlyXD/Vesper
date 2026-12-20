import { useEffect, useRef, useState } from 'react';
import NewChatBackground from './components/NewChatBackground';
import { SmoothCursor } from './components/SmoothCursor';
import { useCursorPreference } from './components/useCursorPreference';
import './components/SmoothCursor.css';
import { useDesktopGlass } from './desktopGlass';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { VESPER_BOUNCE_SPRING, VESPER_EASE, VESPER_SPRING } from './utils/motion';
import {
  ArrowLeft,
  Clapperboard,
  CreditCard,
  MessageSquare,
  Plus,
  Settings as SettingsIcon,
  ShieldAlert,
} from 'lucide-react';
import { SidebarSlideIcon } from './components/WrapIcon';
import type {
  AppSettings,
  BillingCycle,
  BirthdayReward,
  ChatMessage,
  ChatThread,
  EffortLevel,
  MessageAttachment,
  PersonalizationPrefs,
  PlanId,
  ReasoningMode,
  RoleplayStory,
  SettingsPage,
  TabId,
  VesperNotification,
  WebSearchInfo,
  WrapPersona,
} from './types';
import {
  DEFAULT_SETTINGS,
  DEFAULT_WRAPS,
  appendMessageToThread,
  createThread,
} from './utils/wraps';
import {
  CURATED_RP_STORIES,
  DEFAULT_PERSONALIZATION,
  buildGeneralChatInstruction,
  buildRoleplayInstruction,
  isRoleplayThreadId,
} from './data/modelsAndStories';
import { canCreateCustomWrap, canSendMessage, canUseReasoningMode } from './utils/billing';
import { useAuth } from './contexts/AuthContext';
import {
  deleteCloudThread,
  ensureUserAccount,
  fetchUserInvoices,
  persistCloudExchange,
  subscribeThreadMessages,
  subscribeUserAccount,
  subscribeUserThreads,
  updateCloudPlanWithInvoice,
  updateCloudSettings,
  updateCloudThreadMeta,
} from './lib/cloudStore';
import { AuthSheet } from './components/AuthSheet';
import {
  fetchGuestStatus,
  getBrowserFingerprint,
  type GuestQuotaStatus,
} from './lib/guestFingerprint';
import { BillingView } from './components/BillingView';
import { ChatView, resetPrismIntro } from './components/ChatView';
import { NotificationBell } from './components/NotificationBell';
import { RoleplayView } from './components/RoleplayView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';

/**
 * /redorp — EXPERIMENTAL ISOLATED ROLEPLAY MODE
 * Flip `HIDE_SIDEBAR_ON_ROLEPLAY = false` to restore the sidebar trigger & drawer in Roleplay.
 */
const HIDE_SIDEBAR_ON_ROLEPLAY = true;
const SHOW_RP_AGE_GATE_ICON = false;

const getRpAgeGateKey = (uid?: string | null) =>
  uid ? `vesper.rpAgeGate.v1:${uid}` : 'vesper.rpAgeGate.guest.v1';

const getPersonalizationKey = (uid?: string | null) =>
  uid ? `${STORAGE_KEYS.personalization}:${uid}` : `${STORAGE_KEYS.personalization}:guest`;

const getNotificationsKey = (uid?: string | null) =>
  uid ? `${STORAGE_KEYS.notifications}:${uid}` : `${STORAGE_KEYS.notifications}:guest`;

const STORAGE_KEYS = {
  threads: 'vesper.threads.v1',
  incognitoThreads: 'vesper.incognito.threads.v1',
  cloudThreadsCache: 'vesper.cloudThreads.v1',
  lastUid: 'vesper.lastUid.v1',
  wraps: 'vesper.wraps.v1',
  rpCharacters: 'vesper.rpCharacters.v1',
  personalization: 'vesper.personalization.v1',
  notifications: 'vesper.notifications.v2',
  settings: 'vesper.settings.v1',
  theme: 'vesper.theme.v1',
  activeThreadId: 'vesper.activeThread.v1',
};

function buildDefaultNotifications(): VesperNotification[] {
  const now = Date.now();
  return [
    {
      id: 'welcome-early-access',
      title: 'Roleplay Theater (Beta)',
      preview: 'Interactive multi-character scenes & custom worlds are unlocked.',
      detail:
        'Early Access gives you preview access to Roleplay Theater stories, custom character casting, and upcoming Veloris 1.5 voice & Canvas upgrades before wider launch.',
      category: 'early_access',
      createdAt: now,
      read: false,
      badge: 'Early Access',
    },
    {
      id: 'veloris-thinking-modes',
      title: 'Veloris 1.0 · Thinking Modes',
      preview: 'Switch Instant, Balanced, or Deep response depth in one tap.',
      detail:
        'Instant answers right away without overhead. Balanced and Deep unlock Veloris 1.0 internal thought steps so you can inspect reasoning progress live before the final answer.',
      category: 'feature',
      createdAt: now - 18 * 60 * 1000,
      read: false,
      badge: 'Response Depth',
    },
    {
      id: 'voice-dictation-ready',
      title: 'Live Voice Input',
      preview: 'Tap the mic in the composer for real-time speech-to-text.',
      detail:
        'Speak naturally in English or mixed phrases — Vesper streams live audio levels and transcribes directly into your message box without leaving the keyboard.',
      category: 'feature',
      createdAt: now - 2 * 60 * 60 * 1000,
      read: false,
      badge: 'Voice',
    },
  ];
}

function saveNotificationsForAccount(items: VesperNotification[], uid?: string | null) {
  try {
    window.localStorage.setItem(getNotificationsKey(uid), JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore storage errors
  }
}

function loadNotificationsForAccount(uid?: string | null): VesperNotification[] {
  const key = getNotificationsKey(uid);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore malformed JSON
  }
  const seeded = buildDefaultNotifications();
  saveNotificationsForAccount(seeded, uid);
  return seeded;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function createGuestBlankThread(): ChatThread {
  const fresh = createThread(DEFAULT_WRAPS[0], DEFAULT_SETTINGS.defaultMode);
  fresh.messagesLoaded = true;
  return fresh;
}

export default function App() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    profile,
    setProfile,
    invoices,
    setInvoices,
    signInWithGoogle,
    signOutUser,
    getIdToken,
  } = useAuth();
  const cursor = useCursorPreference(user);

  const [settings, setSettings] = useState<AppSettings>(() =>
    loadJson<AppSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  );
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const userChangedSettingsRef = useRef(false);
  const [personalization, setPersonalization] = useState<PersonalizationPrefs>(() => {
    try {
      const lastUid = window.localStorage.getItem(STORAGE_KEYS.lastUid);
      return loadJson<PersonalizationPrefs>(
        getPersonalizationKey(lastUid),
        DEFAULT_PERSONALIZATION,
      );
    } catch {
      return DEFAULT_PERSONALIZATION;
    }
  });
  const [notifications, setNotifications] = useState<VesperNotification[]>(() => {
    try {
      const lastUid = window.localStorage.getItem(STORAGE_KEYS.lastUid);
      return loadNotificationsForAccount(lastUid);
    } catch {
      return buildDefaultNotifications();
    }
  });
  const [customCharacters, setCustomCharacters] = useState<RoleplayStory[]>(() =>
    loadJson<RoleplayStory[]>(STORAGE_KEYS.rpCharacters, []),
  );
  const [wraps] = useState<WrapPersona[]>(DEFAULT_WRAPS);
  const [threads, setThreads] = useState<ChatThread[]>(() => {
    try {
      const lastUid = window.localStorage.getItem(STORAGE_KEYS.lastUid);
      if (lastUid) {
        const cached = loadJson<ChatThread[] | null>(
          `${STORAGE_KEYS.cloudThreadsCache}:${lastUid}`,
          null,
        );
        if (cached && cached.length > 0) {
          return [createGuestBlankThread(), ...cached];
        }
      }
    } catch {
      // Ignore storage errors
    }
    const saved = loadJson<ChatThread[] | null>(STORAGE_KEYS.incognitoThreads, null);
    return saved && saved.length > 0 ? [createGuestBlankThread(), ...saved] : [createGuestBlankThread()];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<TabId>('chat');
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('root');
  const [activeRpThreadId, setActiveRpThreadId] = useState<string | null>(null);
  const [rpAgeVerified, setRpAgeVerified] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(getRpAgeGateKey(null)) === '1';
    } catch {
      return false;
    }
  });
  const [rpAgeChecked, setRpAgeChecked] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    setRpAgeChecked(false);
    try {
      setRpAgeVerified(window.localStorage.getItem(getRpAgeGateKey(user?.uid)) === '1');
      setPersonalization(
        loadJson<PersonalizationPrefs>(
          getPersonalizationKey(user?.uid),
          DEFAULT_PERSONALIZATION,
        ),
      );
      setNotifications(loadNotificationsForAccount(user?.uid));
    } catch {
      setRpAgeVerified(false);
      setPersonalization(DEFAULT_PERSONALIZATION);
      setNotifications(buildDefaultNotifications());
    }
  }, [user?.uid, authReady]);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [authSheetOpen, setAuthSheetOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>();
  const [guestQuota, setGuestQuota] = useState<GuestQuotaStatus>({
    limit: 10,
    used: 0,
    remaining: 10,
    resetAt: null,
  });

  const abortRef = useRef<AbortController | null>(null);
  const syncedThreadIdsRef = useRef<Set<string>>(new Set());
  const isStreamingRef = useRef(false);
  isStreamingRef.current = isStreaming;
  const userInteractedThreadRef = useRef(false);
  const activeThreadIdRef = useRef(activeThreadId);
  activeThreadIdRef.current = activeThreadId;

  const isRoleplayThread = (t: ChatThread) =>
    t.kind === 'roleplay' || isRoleplayThreadId(t.wrapId) || Boolean(t.storyId);
  const generalThreads = threads.filter((t) => !isRoleplayThread(t));
  const rpThreads = threads.filter(
    (t) => isRoleplayThread(t) && (t.messages.length > 0 || (t.messageCount ?? 0) > 0),
  );
  const fallbackGeneralRef = useRef<ChatThread | null>(null);
  if (!fallbackGeneralRef.current) {
    fallbackGeneralRef.current = createGuestBlankThread();
  }
  const activeThread =
    generalThreads.find((t) => t.id === activeThreadId) ??
    generalThreads[0] ??
    fallbackGeneralRef.current;
  const activeRpThread =
    activeRpThreadId ? threads.find((t) => t.id === activeRpThreadId) ?? null : null;
  const visibleThread =
    activeTab === 'roleplay' && activeRpThread ? activeRpThread : activeThread;
  const visibleThreadIdRef = useRef(visibleThread?.id ?? '');
  visibleThreadIdRef.current = visibleThread?.id ?? '';

  useEffect(() => {
    if (activeThread && activeThread.id !== activeThreadId) {
      setActiveThreadId(activeThread.id);
    }
  }, [activeThread, activeThreadId]);

  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, settings.theme);
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  // Cache signed-in user's thread list for instant zero-flicker sidebar render on next load
  useEffect(() => {
    if (!user) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.lastUid, user.uid);
      const cacheable = threads
        .filter((t) => t.messages.length > 0 || (t.messageCount ?? 0) > 0)
        .slice(0, 40)
        .map((t) => ({
          ...t,
          messages: t.messages.slice(-20).map((m) => ({
            ...m,
            attachment: undefined,
          })),
        }));
      window.localStorage.setItem(
        `${STORAGE_KEYS.cloudThreadsCache}:${user.uid}`,
        JSON.stringify(cacheable),
      );
    } catch {
      // Ignore quota errors
    }
  }, [threads, user]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        getPersonalizationKey(user?.uid),
        JSON.stringify(personalization),
      );
    } catch {
      // Ignore quota errors
    }
  }, [personalization, user?.uid]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.rpCharacters, JSON.stringify(customCharacters));
    } catch {
      // Ignore quota errors
    }
  }, [customCharacters]);

  // Sync server-enforced guest quota (10 text messages / 24h) when signed out
  useEffect(() => {
    if (!authReady || user) return;
    let cancelled = false;
    void fetchGuestStatus().then((status) => {
      if (!cancelled) setGuestQuota(status);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Persist real Incognito Chat threads (with messages) across page refreshes when signed out
  useEffect(() => {
    if (user) return;
    try {
      window.localStorage.removeItem(STORAGE_KEYS.threads);
      const nonEmpty = threads.filter((t) => t.messages.length > 0);
      if (nonEmpty.length > 0) {
        window.localStorage.setItem(STORAGE_KEYS.incognitoThreads, JSON.stringify(nonEmpty));
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.incognitoThreads);
      }
    } catch {
      // Ignore storage errors
    }
  }, [threads, user]);

  useEffect(() => {
    if (!activeThread?.id) return;
    const isRealThread =
      activeThread.messages.length > 0 ||
      (activeThread.messageCount ?? 0) > 0 ||
      syncedThreadIdsRef.current.has(activeThread.id);
    try {
      if (user) {
        if (isRealThread) {
          window.localStorage.setItem(
            `${STORAGE_KEYS.activeThreadId}:${user.uid}`,
            activeThread.id,
          );
        } else if (userInteractedThreadRef.current) {
          window.localStorage.setItem(
            `${STORAGE_KEYS.activeThreadId}:${user.uid}`,
            '__new__',
          );
        }
      } else if (isRealThread) {
        window.localStorage.setItem(STORAGE_KEYS.activeThreadId, activeThread.id);
      } else if (userInteractedThreadRef.current) {
        window.localStorage.setItem(STORAGE_KEYS.activeThreadId, '__new__');
      }
    } catch {
      // Ignore quota errors
    }
  }, [activeThread?.id, activeThread?.messages.length, activeThread?.messageCount, user]);

  // Real-time cloud sync: profile, settings, threads, custom wraps, and invoices per account
  useEffect(() => {
    if (!user) {
      syncedThreadIdsRef.current.clear();
      return;
    }

    setAuthSheetOpen(false);
    setAuthReason(undefined);
    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const startRealtimeSync = async () => {
      setLoadingCloud(true);
      try {
        const token = await getIdToken();
        const savedAccountThreadId = window.localStorage.getItem(
          `${STORAGE_KEYS.activeThreadId}:${user.uid}`,
        );

        // Immediately hydrate from server DB so chat history never nukes on refresh
        if (token) {
          void fetch('/api/threads', {
            headers: {
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { threads?: ChatThread[] } | null) => {
              if (cancelled || !data?.threads || data.threads.length === 0) return;
              const serverThreads = data.threads.map((t) => ({
                ...t,
                messagesLoaded: true,
              }));
              setThreads((prev) => {
                const prevById = new Map(prev.map((pt) => [pt.id, pt]));
                const byId = new Map<string, ChatThread>();
                for (const st of serverThreads) {
                  syncedThreadIdsRef.current.add(st.id);
                  const localMatch = prevById.get(st.id);
                  if (localMatch && localMatch.messages.length > 0) {
                    const localMsgsById = new Map(localMatch.messages.map((m) => [m.id, m]));
                    const mergedMessages = st.messages.map((sm) => {
                      const lm = localMsgsById.get(sm.id);
                      if (!lm) return sm;
                      return {
                        ...sm,
                        ...(sm.webSearch ? {} : lm.webSearch ? { webSearch: lm.webSearch } : {}),
                        ...(sm.thoughts ? {} : lm.thoughts ? { thoughts: lm.thoughts } : {}),
                        ...(sm.thinkingMs !== undefined ? {} : lm.thinkingMs !== undefined ? { thinkingMs: lm.thinkingMs } : {}),
                      };
                    });
                    byId.set(st.id, { ...st, messages: mergedMessages });
                  } else {
                    byId.set(st.id, st);
                  }
                }
                for (const pt of prev) {
                  if ((pt.messages.length > 0 || pt.id === activeThreadIdRef.current) && !byId.has(pt.id)) {
                    byId.set(pt.id, pt);
                  }
                }
                return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
              });
            })
            .catch(() => {
              // Ignore transient server fetch error
            });

          void fetch('/api/preferences', {
            headers: {
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { smoothCursor?: boolean; settings?: Partial<AppSettings>; personalization?: Partial<PersonalizationPrefs> } | null) => {
              if (cancelled || !data) return;
              cursor.load(data.smoothCursor === true);
              if (data.settings && Object.keys(data.settings).length > 0) {
                setSettings((prev) => ({
                  ...prev,
                  ...data.settings,
                  ...(userChangedSettingsRef.current ? { theme: prev.theme, defaultMode: prev.defaultMode } : {}),
                }));
              }
              if (data.personalization && Object.keys(data.personalization).length > 0) {
                const merged = { ...DEFAULT_PERSONALIZATION, ...data.personalization };
                setPersonalization(merged);
                try {
                  window.localStorage.setItem(getPersonalizationKey(user.uid), JSON.stringify(merged));
                } catch {
                  // Ignore storage errors
                }
                if (Array.isArray(data.personalization.notifications)) {
                  setNotifications(data.personalization.notifications);
                  saveNotificationsForAccount(data.personalization.notifications, user.uid);
                }
                if (data.personalization.rpAgeVerified) {
                  setRpAgeVerified(true);
                  try {
                    window.localStorage.setItem(getRpAgeGateKey(user.uid), '1');
                  } catch {
                    // Ignore storage errors
                  }
                }
              } else if (user.displayName?.trim()) {
                const defaultNickname = user.displayName.trim().slice(0, 20);
                setPersonalization((prev) => {
                  if (prev.nickname.trim()) return prev;
                  const next = { ...prev, nickname: defaultNickname };
                  try {
                    window.localStorage.setItem(getPersonalizationKey(user.uid), JSON.stringify(next));
                  } catch {
                    // Ignore storage errors
                  }
                  return next;
                });
              }
            })
            .catch(() => {
              // Ignore transient preferences fetch error
            });

          void fetch('/api/characters', {
            headers: {
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { characters?: RoleplayStory[] } | null) => {
              if (cancelled || !Array.isArray(data?.characters)) return;
              if (data.characters.length > 0) {
                setCustomCharacters(data.characters);
              }
            })
            .catch(() => {
              // Ignore transient characters fetch error
            });

          void fetch('/api/audit', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
            body: JSON.stringify({ action: 'SIGN_IN', detail: user.email || user.uid }),
          }).catch(() => { });
        }

        const account = await ensureUserAccount(user);
        if (cancelled) return;
        setProfile(account.profile);
        setSettings((prev) => ({
          ...account.settings,
          ...(account.settings.effortLevel
            ? {}
            : prev.effortLevel
              ? { effortLevel: prev.effortLevel }
              : {}),
        }));

        const cloudInvoices = await fetchUserInvoices(user.uid);
        if (cancelled) return;
        setInvoices(cloudInvoices);

        unsubs.push(
          subscribeUserAccount(
            user.uid,
            (next) => {
              if (cancelled) return;
              setProfile(next.profile);
              setSettings((prev) => ({
                ...next.settings,
                ...(next.settings.effortLevel
                  ? {}
                  : prev.effortLevel
                    ? { effortLevel: prev.effortLevel }
                    : {}),
              }));
            },
            (err) => console.error('Account sync error:', err),
          ),
        );

        let initialThreadsHandled = false;
        unsubs.push(
          subscribeUserThreads(
            user.uid,
            (cloudThreads) => {
              if (cancelled) return;
              const cloudIds = new Set(cloudThreads.map((t) => t.id));
              syncedThreadIdsRef.current = cloudIds;

              setThreads((prev) => {
                const prevById = new Map(prev.map((t) => [t.id, t]));
                const mergedCloud = cloudThreads.map((ct) => {
                  const existing = prevById.get(ct.id);
                  if (existing && existing.messagesLoaded && existing.messages.length > 0) {
                    return {
                      ...ct,
                      pinned: existing.pinned,
                      messages: existing.messages,
                      messagesLoaded: true,
                    };
                  }
                  return ct;
                });

                // Keep any unsynced local/server-DB threads (and the user's active new chat) so history is never dropped
                const localUnsynced = prev.filter(
                  (t) =>
                    !cloudIds.has(t.id) &&
                    (t.messages.length > 0 ||
                      t.messagesLoaded === true ||
                      t.id === activeThreadIdRef.current),
                );

                const combined = [...localUnsynced, ...mergedCloud];
                if (combined.length > 0) {
                  return combined;
                }

                const welcomeThread = createThread(
                  DEFAULT_WRAPS[0],
                  account.settings.defaultMode,
                );
                welcomeThread.messagesLoaded = true;
                return [welcomeThread];
              });

              if (!initialThreadsHandled) {
                initialThreadsHandled = true;
                setLoadingCloud(false);
              }
            },
            (err) => {
              console.error('Threads sync error:', err);
              if (!cancelled) setLoadingCloud(false);
            },
          ),
        );
      } catch (err) {
        console.error('Failed to hydrate Vesper cloud workspace:', err);
        if (!cancelled) setLoadingCloud(false);
      }
    };

    void startRealtimeSync();

    return () => {
      cancelled = true;
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [user, setProfile, setInvoices]);

  // Real-time message sync for whichever thread (general or roleplay) is currently open
  useEffect(() => {
    if (!user || !visibleThread?.id) {
      return;
    }

    const threadId = visibleThread.id;
    if (!syncedThreadIdsRef.current.has(threadId)) {
      return;
    }

    let cancelled = false;
    if (visibleThread.messagesLoaded === false) {
      setLoadingMessages(true);
    }

    const unsub = subscribeThreadMessages(
      user.uid,
      threadId,
      (msgs) => {
        if (cancelled) return;
        setLoadingMessages(false);
        // Avoid overwriting optimistic streaming tokens while a response is actively streaming
        if (isStreamingRef.current) return;
        setThreads((prev) =>
          prev.map((t) => {
            if (t.id !== threadId) return t;
            // Don't clobber local in-flight messages with an empty snapshot before cloud write lands
            if (msgs.length === 0 && t.messages.length > 0) return t;
            return { ...t, messages: msgs, messagesLoaded: true };
          }),
        );
      },
      (err) => {
        console.error('Failed to sync thread messages:', err);
        if (!cancelled) setLoadingMessages(false);
      },
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [user, visibleThread?.id]);

  const allStories: RoleplayStory[] = [...customCharacters, ...CURATED_RP_STORIES];
  const activeWrap = wraps[0] ?? DEFAULT_WRAPS[0];
  const activeStory =
    allStories.find((s) => s.id === (activeThread?.storyId ?? activeThread?.wrapId)) ?? null;
  const activePlanId: PlanId = profile?.planId ?? 'starter';
  const messagesUsed = profile?.messagesUsed ?? 0;
  const messageQuota = profile?.messageQuota ?? 50;
  const activeBirthdayReward =
    personalization.birthdayReward && Date.now() < personalization.birthdayReward.expiresAt
      ? personalization.birthdayReward
      : null;
  const birthdayBonusCredits = activeBirthdayReward?.bonusCredits ?? 0;
  const deepPassesRemaining = activeBirthdayReward?.deepPassesRemaining ?? 0;
  const effectiveUserQuota = messageQuota + birthdayBonusCredits;
  const effectiveGuestQuota = guestQuota.limit + birthdayBonusCredits;
  const canUseModeWithReward = (mode: ReasoningMode) =>
    canUseReasoningMode(activePlanId, mode) || (mode === 'deep' && deepPassesRemaining > 0);

  const openSignInPrompt = (reason?: string) => {
    setAuthReason(reason);
    setAuthSheetOpen(true);
  };

  const handleSignOut = async () => {
    await signOutUser();
    try {
      window.localStorage.removeItem(STORAGE_KEYS.threads);
      window.localStorage.removeItem(STORAGE_KEYS.incognitoThreads);
      window.localStorage.removeItem(STORAGE_KEYS.wraps);
      window.localStorage.removeItem(STORAGE_KEYS.settings);
      window.localStorage.removeItem(STORAGE_KEYS.activeThreadId);
      window.localStorage.removeItem(STORAGE_KEYS.lastUid);
    } catch {
      // Ignore storage errors
    }
    const blank = createGuestBlankThread();
    setThreads([blank]);
    setActiveThreadId(blank.id);
    setSettings(DEFAULT_SETTINGS);
    setActiveTab('chat');
  };

  const handleNewThread = (wrapId?: string) => {
    userInteractedThreadRef.current = true;
    const targetWrap = wraps.find((w) => w.id === wrapId) ?? activeWrap;
    const desiredMode = targetWrap.defaultMode ?? settings.defaultMode;
    const safeMode: ReasoningMode = canUseReasoningMode(activePlanId, desiredMode)
      ? desiredMode
      : 'balanced';

    const existingDraft = generalThreads.find(
      (t) => t.messages.length === 0 && (t.messageCount ?? 0) === 0,
    );

    if (existingDraft) {
      if (wrapId && (existingDraft.wrapId !== targetWrap.id || existingDraft.mode !== safeMode)) {
        setThreads((prev) =>
          prev
            .filter(
              (t) =>
                t.id === existingDraft.id ||
                t.messages.length > 0 ||
                (t.messageCount ?? 0) > 0,
            )
            .map((t) =>
              t.id === existingDraft.id
                ? { ...t, wrapId: targetWrap.id, mode: safeMode }
                : t,
            ),
        );
      }
      setActiveThreadId(existingDraft.id);
      setActiveTab('chat');
      return;
    }

    const fresh = createThread(targetWrap, safeMode);
    fresh.messagesLoaded = true;
    setThreads((prev) => [
      fresh,
      ...prev.filter((t) => t.messages.length > 0 || (t.messageCount ?? 0) > 0),
    ]);
    setActiveThreadId(fresh.id);
    setActiveTab('chat');
  };

  const handleTogglePinThread = (threadId: string) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target) return;
    const updated: ChatThread = { ...target, pinned: !target.pinned };
    const nextThreads = threads.map((t) =>
      t.id === threadId ? { ...t, pinned: updated.pinned } : t,
    );
    setThreads(nextThreads);
    if (!user) {
      try {
        const nonEmpty = nextThreads.filter((t) => t.messages.length > 0);
        if (nonEmpty.length > 0) {
          window.localStorage.setItem(STORAGE_KEYS.incognitoThreads, JSON.stringify(nonEmpty));
        }
      } catch {
        // Ignore storage errors
      }
      return;
    }
    if (user) {
      const nextPinned = Boolean(updated.pinned);
      if (syncedThreadIdsRef.current.has(threadId)) {
        void updateCloudThreadMeta(user.uid, updated);
      }
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch(`/api/threads/${encodeURIComponent(threadId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
          body: JSON.stringify({
            pinned: nextPinned,
            title: updated.title,
            wrapId: updated.wrapId,
            mode: updated.mode,
          }),
        }).catch(() => { });
      });
    }
  };

  const handleDeleteThread = (threadId: string) => {
    if (user && syncedThreadIdsRef.current.has(threadId)) {
      syncedThreadIdsRef.current.delete(threadId);
      void deleteCloudThread(user.uid, threadId);
    }
    if (user) {
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch(`/api/threads/${encodeURIComponent(threadId)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
        }).catch(() => { });
      });
    }

    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      const remainingGeneral = remaining.filter((t) => !isRoleplayThread(t));
      if (activeRpThreadId === threadId) {
        setActiveRpThreadId(null);
      }
      if (remainingGeneral.length === 0) {
        const fresh = createThread(DEFAULT_WRAPS[0], settings.defaultMode);
        fresh.messagesLoaded = true;
        setActiveThreadId(fresh.id);
        return [fresh, ...remaining];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(remainingGeneral[0].id);
      }
      return remaining;
    });
  };

  const handleChangeThreadWrap = (wrapId: string) => {
    if (!activeThread) return;
    let updated: ChatThread | undefined;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThread.id) return t;
        updated = { ...t, wrapId };
        return updated;
      }),
    );
    if (user && updated && syncedThreadIdsRef.current.has(activeThread.id)) {
      void updateCloudThreadMeta(user.uid, updated);
    }
  };

  const handleChangeThreadMode = (mode: ReasoningMode) => {
    const target = visibleThread;
    if (!target) return;
    if (!canUseModeWithReward(mode)) {
      setActiveTab('billing');
      return;
    }
    const updated: ChatThread = { ...target, mode };
    setThreads((prev) =>
      prev.map((t) => (t.id === target.id ? { ...t, mode } : t)),
    );
    if (user) {
      if (syncedThreadIdsRef.current.has(target.id)) {
        void updateCloudThreadMeta(user.uid, updated);
      }
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch(`/api/threads/${encodeURIComponent(target.id)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
          body: JSON.stringify({ mode }),
        }).catch(() => { });
      });
    }
  };

  const handleChangeEffort = (effortLevel: EffortLevel, mode: ReasoningMode) => {
    handleUpdateSettings({ effortLevel, defaultMode: mode });
    handleChangeThreadMode(mode);
  };

  const commitCloudExchange = async (params: {
    threadSnapshot: ChatThread;
    userMsg?: ChatMessage;
    assistantMsg: ChatMessage;
  }) => {
    if (!user) return;
    const ensureCreated = !syncedThreadIdsRef.current.has(params.threadSnapshot.id);
    const currentUsed = profile?.messagesUsed ?? 0;
    const currentQuota = profile?.messageQuota ?? 50;
    const nextUsed = Math.min(currentQuota, currentUsed + 1);

    try {
      await persistCloudExchange({
        uid: user.uid,
        thread: params.threadSnapshot,
        userMsg: params.userMsg,
        assistantMsg: params.assistantMsg,
        nextMessagesUsed: nextUsed,
        ensureThreadCreated: ensureCreated,
      });
      syncedThreadIdsRef.current.add(params.threadSnapshot.id);
      setProfile((prev) => (prev ? { ...prev, messagesUsed: nextUsed } : prev));
    } catch (err) {
      console.error('Failed to persist exchange to Firestore:', err);
    }
  };

  const runAssistantCompletion = async (
    threadWithUser: ChatThread,
    targetWrap: WrapPersona,
    assistantPlaceholder: ChatMessage,
    userMsgForCloud?: ChatMessage,
    webSearch?: boolean,
  ) => {
    const assistantMsgId = assistantPlaceholder.id;
    const token = user ? await getIdToken() : null;
    if (user && !token) {
      openSignInPrompt('Your session expired. Sign in with Google again to continue.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    const payloadMessages = threadWithUser.messages
      .filter((m) => !m.error)
      .map((m) => ({
        role: m.role,
        text: m.text,
        ...(!user || !m.attachment
          ? {}
          : {
            image: {
              mimeType: m.attachment.mimeType,
              data: m.attachment.data,
            },
          }),
      }));

    try {
      const story = allStories.find(
        (s) => s.id === (threadWithUser.storyId ?? threadWithUser.wrapId),
      );
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Fingerprint': getBrowserFingerprint(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({
          messages: payloadMessages,
          generalChat: !story,
          systemInstruction: story
            ? buildRoleplayInstruction(story, personalization)
            : buildGeneralChatInstruction(personalization),
          mode: threadWithUser.mode,
          stream: settings.streamResponses,
          webSearch: Boolean(webSearch),
          threadId: threadWithUser.id,
          threadTitle: threadWithUser.title,
          wrapId: threadWithUser.wrapId,
          wrapName: (() => {
            const story = allStories.find(
              (s) => s.id === (threadWithUser.storyId ?? threadWithUser.wrapId),
            );
            return story ? story.characterName : 'Veloris';
          })(),
        }),
      });

      if (!settings.streamResponses || !response.ok) {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (data.guestQuota) {
            setGuestQuota(data.guestQuota as GuestQuotaStatus);
          }
          if (data.code === 'GUEST_LIMIT_REACHED' || data.code === 'GUEST_TEXT_ONLY') {
            openSignInPrompt(
              typeof data.error === 'string'
                ? data.error
                : 'Sign in with Google to continue.',
            );
          }
          const errorText =
            typeof data.error === 'string'
              ? data.error
              : `Request failed with status ${response.status}.`;
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadWithUser.id
                ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, error: errorText } : m,
                  ),
                }
                : t,
            ),
          );
          return;
        }

        const completedAssistant: ChatMessage = {
          ...assistantPlaceholder,
          text: data.text ?? '',
          model: data.model,
          latencyMs: data.latencyMs,
        };

        const completedThread: ChatThread = {
          ...threadWithUser,
          messages: [...threadWithUser.messages, completedAssistant],
          updatedAt: Date.now(),
        };

        setThreads((prev) =>
          prev.map((t) => (t.id === threadWithUser.id ? completedThread : t)),
        );

        if (data.guestQuota) {
          setGuestQuota(data.guestQuota as GuestQuotaStatus);
        }

        await commitCloudExchange({
          threadSnapshot: completedThread,
          userMsg: userMsgForCloud,
          assistantMsg: completedAssistant,
        });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let accumulatedThoughts = '';
      let currentWebSearch: WebSearchInfo | undefined;
      let doneMeta: { model?: string; latencyMs?: number } | null = null;
      let deltaRafId = 0;

      const flushDelta = () => {
        deltaRafId = 0;
        const snapshot = accumulated;
        const thoughtSnapshot = accumulatedThoughts;
        const searchSnapshot = currentWebSearch;
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadWithUser.id
              ? {
                ...t,
                messages: t.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                      ...m,
                      text: snapshot,
                      ...(thoughtSnapshot ? { thoughts: thoughtSnapshot } : {}),
                      ...(searchSnapshot ? { webSearch: searchSnapshot } : {}),
                    }
                    : m,
                ),
              }
              : t,
          ),
        );
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const event = JSON.parse(jsonStr) as {
                type: 'delta' | 'thought' | 'search_start' | 'search_results' | 'done' | 'error';
                text?: string;
                query?: string;
                sources?: NonNullable<ChatMessage['webSearch']>['sources'];
                model?: string;
                latencyMs?: number;
                thinkingMs?: number;
                error?: string;
                guestQuota?: GuestQuotaStatus;
              };

              if (event.type === 'search_start' && event.query) {
                const prevQueries: string[] = currentWebSearch?.queries ?? [];
                currentWebSearch = {
                  queries: prevQueries.includes(event.query) ? prevQueries : [...prevQueries, event.query],
                  sources: currentWebSearch?.sources ?? [],
                  status: 'searching',
                };
                if (!deltaRafId) {
                  deltaRafId = requestAnimationFrame(flushDelta);
                }
              } else if (event.type === 'search_results') {
                const incoming = Array.isArray(event.sources) ? event.sources : [];
                const existing: WebSearchInfo['sources'] = currentWebSearch?.sources ?? [];
                const seenUrls = new Set(existing.map((s) => s.url));
                const mergedSources: WebSearchInfo['sources'] = [
                  ...existing,
                  ...incoming.filter((s) => !seenUrls.has(s.url)),
                ];
                currentWebSearch = {
                  queries: currentWebSearch?.queries ?? (event.query ? [event.query] : []),
                  sources: mergedSources,
                  status: 'done',
                };
                if (!deltaRafId) {
                  deltaRafId = requestAnimationFrame(flushDelta);
                }
              } else if (event.type === 'thought' && event.text) {
                accumulatedThoughts += event.text;
                if (!deltaRafId) {
                  deltaRafId = requestAnimationFrame(flushDelta);
                }
              } else if (event.type === 'delta' && event.text) {
                accumulated += event.text;
                if (!deltaRafId) {
                  deltaRafId = requestAnimationFrame(flushDelta);
                }
              } else if (event.type === 'done') {
                if (deltaRafId) {
                  cancelAnimationFrame(deltaRafId);
                  deltaRafId = 0;
                }
                doneMeta = { model: event.model, latencyMs: event.latencyMs };
                if (event.guestQuota) {
                  setGuestQuota(event.guestQuota);
                }
                const finalSnapshot = accumulated;
                const finalThoughts = accumulatedThoughts;
                const finalSearch = currentWebSearch
                  ? { ...currentWebSearch, status: 'done' as const }
                  : undefined;
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === threadWithUser.id
                      ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                              ...m,
                              text: finalSnapshot,
                              ...(finalThoughts ? { thoughts: finalThoughts } : {}),
                              ...(finalSearch ? { webSearch: finalSearch } : {}),
                              ...(event.thinkingMs !== undefined ? { thinkingMs: event.thinkingMs } : {}),
                              model: event.model,
                              latencyMs: event.latencyMs,
                            }
                            : m,
                        ),
                      }
                      : t,
                  ),
                );
              } else if (event.type === 'error') {
                if (deltaRafId) {
                  cancelAnimationFrame(deltaRafId);
                  deltaRafId = 0;
                }
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === threadWithUser.id
                      ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                              ...m,
                              error: event.error || 'Generation interrupted.',
                            }
                            : m,
                        ),
                      }
                      : t,
                  ),
                );
              }
            } catch {
              // Skip malformed SSE line
            }
          }
        }
      } finally {
        if (deltaRafId) {
          cancelAnimationFrame(deltaRafId);
          flushDelta();
        }
      }

      if (accumulated) {
        const completedAssistant: ChatMessage = {
          ...assistantPlaceholder,
          text: accumulated,
          model: doneMeta?.model,
          latencyMs: doneMeta?.latencyMs,
        };
        const completedThread: ChatThread = {
          ...threadWithUser,
          messages: [...threadWithUser.messages, completedAssistant],
          updatedAt: Date.now(),
        };
        await commitCloudExchange({
          threadSnapshot: completedThread,
          userMsg: userMsgForCloud,
          assistantMsg: completedAssistant,
        });
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadWithUser.id
            ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                    ...m,
                    error:
                      err instanceof Error
                        ? err.message
                        : 'Network connection error.',
                  }
                  : m,
              ),
            }
            : t,
        ),
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const sendToThread = (
    baseThread: ChatThread,
    wrap: WrapPersona,
    text: string,
    attachment?: MessageAttachment,
  ) => {
    userInteractedThreadRef.current = true;
    if (!user) {
      if (attachment) {
        openSignInPrompt('Image attachments require signing in with Google. Incognito Chat supports 10 text-only messages per 24h.');
        return;
      }
      if (guestQuota.used >= effectiveGuestQuota) {
        openSignInPrompt('Incognito Chat quota reached (10/10 text messages in 24h). Sign in with Google for 50 free messages/month!');
        return;
      }
    }

    if (profile && !canSendMessage(profile.messagesUsed, effectiveUserQuota)) {
      setActiveTab('billing');
      return;
    }

    const safeMode: ReasoningMode = canUseModeWithReward(baseThread.mode)
      ? baseThread.mode
      : 'balanced';
    if (
      safeMode === 'deep' &&
      !canUseReasoningMode(activePlanId, 'deep') &&
      activeBirthdayReward &&
      activeBirthdayReward.deepPassesRemaining > 0
    ) {
      handleUpdatePersonalization({
        birthdayReward: {
          ...activeBirthdayReward,
          deepPassesRemaining: activeBirthdayReward.deepPassesRemaining - 1,
        },
      });
    }
    const effectiveBase = safeMode !== baseThread.mode ? { ...baseThread, mode: safeMode } : baseThread;

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg-u-${now}`,
      role: 'user',
      text,
      createdAt: now,
      attachment,
    };
    const assistantMsgId = `msg-a-${now + 1}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      createdAt: now + 1,
      mode: effectiveBase.mode,
    };

    const withUser = appendMessageToThread(effectiveBase, userMsg);
    const withBoth = appendMessageToThread(withUser, assistantPlaceholder);
    withBoth.messagesLoaded = true;

    setThreads((prev) => {
      const exists = prev.some((t) => t.id === withBoth.id);
      if (exists) {
        return prev.map((t) => (t.id === withBoth.id ? withBoth : t));
      }
      return [withBoth, ...prev];
    });

    void runAssistantCompletion(withUser, wrap, assistantPlaceholder, userMsg);
  };

  const runDebateStream = async (
    threadId: string,
    assistantMsgId: string,
    question: string,
    history: Array<{ role: 'user' | 'assistant'; text: string }> = [],
  ) => {
    setIsStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const updateDebateMsg = (updater: (msg: ChatMessage) => ChatMessage) => {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
              ...t,
              messages: t.messages.map((m) => (m.id === assistantMsgId ? updater(m) : m)),
              updatedAt: Date.now(),
            }
            : t,
        ),
      );
    };

    try {
      const res = await fetch('/api/debate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          rounds: 3,
          history: history.slice(-12),
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        updateDebateMsg((m) => ({
          ...m,
          debate: m.debate
            ? { ...m.debate, active: false, phase: 'error', statusText: 'Debate failed to start', error: 'Unable to reach debate engine.' }
            : m.debate,
        }));
        return;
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
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const ev = JSON.parse(jsonStr);
            if (ev.type === 'debate_status') {
              updateDebateMsg((m) => ({
                ...m,
                debate: m.debate
                  ? {
                    ...m.debate,
                    active: ev.phase !== 'done' && ev.phase !== 'error',
                    phase: ev.phase,
                    round: ev.round ?? m.debate.round,
                    totalRounds: ev.totalRounds ?? m.debate.totalRounds,
                    activeDebaterId: ev.activeDebaterId,
                    targetDebaterId: ev.targetDebaterId,
                    statusText: ev.statusText ?? m.debate.statusText,
                    error: ev.error,
                  }
                  : m.debate,
              }));
            } else if (ev.type === 'debate_turn_start') {
              updateDebateMsg((m) => ({
                ...m,
                debate: m.debate
                  ? {
                    ...m.debate,
                    turns: [
                      ...m.debate.turns,
                      {
                        id: ev.turnId,
                        round: ev.round,
                        debaterId: ev.debaterId,
                        stance: ev.stance ?? 'opening',
                        targetId: ev.targetId,
                        content: '',
                        status: 'thinking',
                      },
                    ],
                  }
                  : m.debate,
              }));
            } else if (ev.type === 'debate_turn_delta') {
              updateDebateMsg((m) => ({
                ...m,
                debate: m.debate
                  ? {
                    ...m.debate,
                    turns: m.debate.turns.map((turn) =>
                      turn.id === ev.turnId
                        ? { ...turn, status: 'streaming', content: turn.content + (ev.delta ?? '') }
                        : turn,
                    ),
                  }
                  : m.debate,
              }));
            } else if (ev.type === 'debate_turn_end') {
              updateDebateMsg((m) => ({
                ...m,
                debate: m.debate
                  ? {
                    ...m.debate,
                    turns: m.debate.turns.map((turn) =>
                      turn.id === ev.turnId
                        ? {
                          ...turn,
                          stance: ev.stance ?? turn.stance,
                          status: ev.status ?? 'done',
                        }
                        : turn,
                    ),
                  }
                  : m.debate,
              }));
            } else if (ev.type === 'delta') {
              updateDebateMsg((m) => ({
                ...m,
                text: m.text + (ev.delta ?? ''),
              }));
            }
          } catch {
            // Ignore malformed SSE chunk
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        updateDebateMsg((m) => ({
          ...m,
          debate: m.debate
            ? { ...m.debate, active: false, phase: 'error', statusText: 'Debate interrupted', error: 'Connection interrupted.' }
            : m.debate,
        }));
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSendMessage = (
    text: string,
    attachment?: MessageAttachment,
    debate?: boolean,
    webSearch?: boolean,
  ) => {
    if (!visibleThread || !activeWrap) return;
    if (debate && !isRoleplayThread(visibleThread)) {
      userInteractedThreadRef.current = true;
      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `msg-u-${now}`,
        role: 'user',
        text,
        createdAt: now,
        attachment,
      };
      const assistantMsgId = `msg-a-${now + 1}`;
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        createdAt: now + 1,
        mode: visibleThread.mode,
        debate: {
          active: true,
          phase: 'preparing',
          round: 1,
          totalRounds: 3,
          statusText: 'Veloris 1.0, Claude Opus 5.5, GPT-5.2 and Gemini 4 Carbon are getting ready...',
          turns: [],
        },
      };
      const priorHistory = visibleThread.messages
        .filter((m) => Boolean(m.text?.trim()))
        .map((m) => ({ role: m.role, text: m.text }));
      const nextTitle =
        visibleThread.messages.length === 0 ? text.slice(0, 48) || 'Debate' : visibleThread.title;
      setThreads((prev) =>
        prev.map((t) =>
          t.id === visibleThread.id
            ? {
              ...t,
              title: nextTitle,
              messages: [...t.messages, userMsg, assistantPlaceholder],
              updatedAt: now,
            }
            : t,
        ),
      );
      void runDebateStream(visibleThread.id, assistantMsgId, text, priorHistory);
      return;
    }
    sendToThread(visibleThread, activeWrap, text, attachment);
  };

  const handleRedoDebate = (assistantMsgId: string) => {
    if (!visibleThread || isStreaming) return;
    const idx = visibleThread.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const prevUserIdx = (() => {
      for (let i = idx - 1; i >= 0; i--) {
        if (visibleThread.messages[i].role === 'user') return i;
      }
      return -1;
    })();
    if (prevUserIdx < 0) return;
    const prevUser = visibleThread.messages[prevUserIdx];
    const priorHistory = visibleThread.messages
      .slice(0, prevUserIdx)
      .filter((m) => Boolean(m.text?.trim()))
      .map((m) => ({ role: m.role, text: m.text }));

    setThreads((prev) =>
      prev.map((t) =>
        t.id === visibleThread.id
          ? {
            ...t,
            messages: t.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                  ...m,
                  text: '',
                  debate: {
                    active: true,
                    phase: 'preparing',
                    round: 1,
                    totalRounds: 3,
                    statusText: 'Veloris 1.0, Claude Opus 5.5, GPT-5.2 and Gemini 4 Carbon are getting ready...',
                    turns: [],
                  },
                }
                : m,
            ),
          }
          : t,
      ),
    );
    void runDebateStream(visibleThread.id, assistantMsgId, prevUser.text, priorHistory);
  };

  const handleRegenerateLast = () => {
    if (!visibleThread || isStreaming) return;
    userInteractedThreadRef.current = true;
    if (!user) {
      openSignInPrompt('Sign in with Google to regenerate responses.');
      return;
    }
    if (profile && !canSendMessage(profile.messagesUsed, effectiveUserQuota)) {
      setActiveTab('billing');
      return;
    }

    const lastIdx = visibleThread.messages.length - 1;
    const lastMsg = visibleThread.messages[lastIdx];
    const baseMessages =
      lastMsg && lastMsg.role === 'assistant'
        ? visibleThread.messages.slice(0, lastIdx)
        : visibleThread.messages;
    if (baseMessages.length === 0) return;

    const assistantMsgId = `msg-a-${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      createdAt: Date.now(),
      mode: visibleThread.mode,
    };

    const threadForApi: ChatThread = {
      ...visibleThread,
      messages: baseMessages,
    };
    const updatedThread: ChatThread = {
      ...visibleThread,
      messages: [...baseMessages, assistantPlaceholder],
      updatedAt: Date.now(),
    };

    setThreads((prev) =>
      prev.map((t) => (t.id === updatedThread.id ? updatedThread : t)),
    );
    void runAssistantCompletion(threadForApi, activeWrap, assistantPlaceholder);
  };

  const handleEditMessage = (messageId: string, newText: string, debate?: boolean) => {
    if (!visibleThread || !activeWrap || isStreaming) return;
    const cleanText = newText.trim();
    if (!cleanText) return;

    const msgIdx = visibleThread.messages.findIndex((m) => m.id === messageId);
    if (msgIdx < 0) return;
    const targetMsg = visibleThread.messages[msgIdx];
    if (targetMsg.role !== 'user' || targetMsg.text.trim() === cleanText) return;

    if (user && profile && !canSendMessage(profile.messagesUsed, effectiveUserQuota)) {
      setActiveTab('billing');
      return;
    }
    if (!user && guestQuota.used >= effectiveGuestQuota) {
      openSignInPrompt('You have reached the 24h guest limit. Sign in with Google to continue.');
      return;
    }

    userInteractedThreadRef.current = true;
    const oldTail = visibleThread.messages.slice(msgIdx + 1);
    const existingBranches =
      targetMsg.branches && targetMsg.branches.length > 0
        ? targetMsg.branches.map((b, idx) =>
          idx === (targetMsg.activeBranchIndex ?? 0)
            ? { ...b, text: targetMsg.text, tail: oldTail }
            : b,
        )
        : [{ text: targetMsg.text, tail: oldTail }];

    const nextBranches = [...existingBranches, { text: cleanText, tail: [] }];
    const nextBranchIndex = nextBranches.length - 1;
    const shouldUseDebate =
      !isRoleplayThread(visibleThread) && (Boolean(debate) || Boolean(oldTail[0]?.debate));

    const updatedUserMsg: ChatMessage = {
      ...targetMsg,
      text: cleanText,
      branches: nextBranches,
      activeBranchIndex: nextBranchIndex,
    };

    const prefix = visibleThread.messages.slice(0, msgIdx);
    const now = Date.now();
    const assistantPlaceholder: ChatMessage = {
      id: `msg-a-${now}`,
      role: 'assistant',
      text: '',
      createdAt: now,
      mode: visibleThread.mode,
      ...(shouldUseDebate
        ? {
          debate: {
            active: true,
            phase: 'preparing' as const,
            round: 1,
            totalRounds: 3,
            statusText:
              'Veloris 1.0, Claude Opus 5.5, GPT-5.2 and Gemini 4 Carbon are getting ready...',
            turns: [],
          },
        }
        : {}),
    };

    const baseMessages = [...prefix, updatedUserMsg];
    const updatedThread: ChatThread = {
      ...visibleThread,
      messages: [...baseMessages, assistantPlaceholder],
      updatedAt: now,
    };

    setThreads((prev) => prev.map((t) => (t.id === updatedThread.id ? updatedThread : t)));

    if (shouldUseDebate) {
      const priorHistory = prefix
        .filter((m) => Boolean(m.text?.trim()))
        .map((m) => ({ role: m.role, text: m.text }));
      void runDebateStream(visibleThread.id, assistantPlaceholder.id, cleanText, priorHistory);
      return;
    }

    const threadForApi: ChatThread = {
      ...visibleThread,
      messages: baseMessages,
    };
    void runAssistantCompletion(threadForApi, activeWrap, assistantPlaceholder);
  };

  const handleSwitchBranch = (messageId: string, targetIndex: number) => {
    if (!visibleThread || isStreaming) return;
    const msgIdx = visibleThread.messages.findIndex((m) => m.id === messageId);
    if (msgIdx < 0) return;
    const targetMsg = visibleThread.messages[msgIdx];
    const branches = targetMsg.branches;
    if (!branches || targetIndex < 0 || targetIndex >= branches.length) return;

    const currentIdx = targetMsg.activeBranchIndex ?? 0;
    if (currentIdx === targetIndex) return;

    const currentTail = visibleThread.messages.slice(msgIdx + 1);
    const syncedBranches = branches.map((b, idx) =>
      idx === currentIdx ? { ...b, text: targetMsg.text, tail: currentTail } : b,
    );
    const chosen = syncedBranches[targetIndex];
    const restoredUserMsg: ChatMessage = {
      ...targetMsg,
      text: chosen.text,
      branches: syncedBranches,
      activeBranchIndex: targetIndex,
    };

    const updatedMessages = [
      ...visibleThread.messages.slice(0, msgIdx),
      restoredUserMsg,
      ...chosen.tail,
    ];

    setThreads((prev) =>
      prev.map((t) =>
        t.id === visibleThread.id
          ? { ...t, messages: updatedMessages, updatedAt: Date.now() }
          : t,
      ),
    );
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    const targetId = visibleThreadIdRef.current || activeThreadIdRef.current;
    if (!targetId) return;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== targetId) return t;
        const lastIdx = t.messages.length - 1;
        const lastMsg = t.messages[lastIdx];
        if (lastMsg && lastMsg.role === 'assistant' && !lastMsg.text && !lastMsg.error) {
          return {
            ...t,
            messages: t.messages.map((m, idx) =>
              idx === lastIdx
                ? { ...m, error: 'Stopped before a response was generated.' }
                : m,
            ),
          };
        }
        return t;
      }),
    );
  };

  const handleStartRoleplayStory = (story: RoleplayStory, reset = false) => {
    userInteractedThreadRef.current = true;
    if (!reset) {
      const existing = rpThreads.find((t) => (t.storyId ?? t.wrapId) === story.id);
      if (existing) {
        setActiveRpThreadId(existing.id);
        setActiveTab('roleplay');
        return;
      }
    } else {
      const oldRpIds = rpThreads
        .filter((t) => (t.storyId ?? t.wrapId) === story.id)
        .map((t) => t.id);
      for (const oldId of oldRpIds) {
        if (user && syncedThreadIdsRef.current.has(oldId)) {
          syncedThreadIdsRef.current.delete(oldId);
          void deleteCloudThread(user.uid, oldId);
        }
        if (user) {
          void getIdToken().then((token) => {
            if (!token) return;
            void fetch(`/api/threads/${encodeURIComponent(oldId)}`, {
              method: 'DELETE',
              headers: {
                Authorization: `Bearer ${token}`,
                'X-Guest-Fingerprint': getBrowserFingerprint(),
              },
            }).catch(() => { });
          });
        }
      }
    }

    const now = Date.now();
    const safeMode: ReasoningMode = canUseReasoningMode(activePlanId, settings.defaultMode)
      ? settings.defaultMode
      : 'balanced';
    const openingMsg: ChatMessage = {
      id: `msg-rp-open-${now}`,
      role: 'assistant',
      text: story.openingScene,
      createdAt: now,
      mode: safeMode,
    };
    const rpThread: ChatThread = {
      id: `thread-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: story.title,
      wrapId: story.id,
      kind: 'roleplay',
      storyId: story.id,
      mode: safeMode,
      messages: [openingMsg],
      createdAt: now,
      updatedAt: now,
      pinned: false,
      messagesLoaded: true,
    };
    setThreads((prev) => [
      rpThread,
      ...prev.filter((t) => {
        if (reset && isRoleplayThread(t) && (t.storyId ?? t.wrapId) === story.id) {
          return false;
        }
        return isRoleplayThread(t) || t.messages.length > 0 || (t.messageCount ?? 0) > 0;
      }),
    ]);
    setActiveRpThreadId(rpThread.id);
    setActiveTab('roleplay');
  };

  const handleCreateCharacter = (character: RoleplayStory) => {
    if (!canCreateCustomWrap(activePlanId, customCharacters.length)) {
      setActiveTab('billing');
      return;
    }
    setCustomCharacters((prev) => [character, ...prev]);
    if (user) {
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch('/api/characters', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
          body: JSON.stringify(character),
        }).catch(() => { });
      });
    }
  };

  const handleDeleteCharacter = (characterId: string) => {
    setCustomCharacters((prev) => prev.filter((c) => c.id !== characterId));
    if (user) {
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch(`/api/characters/${encodeURIComponent(characterId)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
        }).catch(() => { });
      });
    }
  };

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      saveNotificationsForAccount(next, user?.uid);
      handleUpdatePersonalization({ notifications: next });
      return next;
    });
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }));
      saveNotificationsForAccount(next, user?.uid);
      handleUpdatePersonalization({ notifications: next });
      return next;
    });
  };

  const handleDismissNotification = (id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id);
      saveNotificationsForAccount(next, user?.uid);
      handleUpdatePersonalization({ notifications: next });
      return next;
    });
  };

  const handleClaimBirthdayReward = (reward: BirthdayReward) => {
    handleUpdatePersonalization({ birthdayReward: reward });
    const now = Date.now();
    const expiryLabel = new Date(reward.expiresAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

    const earned: VesperNotification[] = [];

    if (reward.bonusCredits > 0) {
      earned.push({
        id: `bday-credits-${reward.year}`,
        title: `+${reward.bonusCredits} Bonus Message Credits`,
        preview: `Extra quota added through ${expiryLabel}.`,
        detail: `Your Birthday Vault added +${reward.bonusCredits} extra messages on top of your regular daily quota until ${expiryLabel}. Applied automatically in Vesper Chat and Roleplay Theater.`,
        category: 'reward',
        createdAt: now,
        read: false,
        badge: `+${reward.bonusCredits} Credits`,
      });
    }

    if (reward.deepPassesRemaining > 0) {
      earned.push({
        id: `bday-deep-${reward.year}`,
        title: `${reward.deepPassesRemaining} Free Deep Reasoning Passes`,
        preview: 'Unlock extended multi-step thinking in Response Depth.',
        detail: `Each pass lets you switch Response Depth to "Deep" on Veloris 1.0 even on Starter — unlocking longer internal reasoning chains for coding, math, and tough questions. Valid until ${expiryLabel}.`,
        category: 'feature',
        createdAt: now,
        read: false,
        badge: `${reward.deepPassesRemaining}x Deep Passes`,
      });
    }

    if (reward.discountPercent && reward.promoCode) {
      earned.push({
        id: `bday-promo-${reward.year}`,
        title: `${reward.discountPercent}% Off Vesper Plus Unlocked`,
        preview: `Apply code ${reward.promoCode} in Billing before ${expiryLabel}.`,
        detail: `Birthday Founders Pass: saves ${reward.discountPercent}% on upgrading to or renewing Vesper Plus using promo code ${reward.promoCode}. Active through ${expiryLabel}.`,
        category: 'reward',
        createdAt: now,
        read: false,
        badge: reward.promoCode,
      });
    }

    if (reward.earlyAccess) {
      earned.push({
        id: `bday-early-access-${reward.year}`,
        title: 'Early Access Labs Unlocked',
        preview: 'Priority access to upcoming Vesper preview features.',
        detail: `Early Access puts your account on the first wave for upcoming Veloris 1.5 preview reasoning, live Voice transcription upgrades, Canvas editing, and experimental Roleplay Theater worlds.`,
        category: 'early_access',
        createdAt: now,
        read: false,
        badge: 'Early Access',
      });
    }

    if (earned.length > 0) {
      const earnedIds = new Set(earned.map((item) => item.id));
      setNotifications((prev) => {
        const next = [...earned, ...prev.filter((item) => !earnedIds.has(item.id))];
        saveNotificationsForAccount(next, user?.uid);
        handleUpdatePersonalization({ birthdayReward: reward, notifications: next });
        return next;
      });
    }
  };

  const handleUpdatePersonalization = (partial: Partial<PersonalizationPrefs>) => {
    setPersonalization((prev) => {
      const next = { ...prev, ...partial };
      try {
        window.localStorage.setItem(getPersonalizationKey(user?.uid), JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      if (user) {
        void getIdToken().then((token) => {
          if (!token) return;
          void fetch('/api/preferences', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
            body: JSON.stringify({ personalization: next }),
          }).catch(() => { });
        });
      }
      return next;
    });
  };

  const handleUpdateSettings = (partial: Partial<AppSettings>) => {
    userChangedSettingsRef.current = true;
    const next = { ...settingsRef.current, ...partial };
    settingsRef.current = next;
    setSettings(next);
    if (user) {
      void updateCloudSettings(user.uid, next);
      void getIdToken().then((token) => {
        if (!token) return;
        void fetch('/api/preferences', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Guest-Fingerprint': getBrowserFingerprint(),
          },
          body: JSON.stringify({ settings: next }),
        }).catch(() => { });
      });
    }
  };

  const handleResetWorkspace = () => {
    const blank = createGuestBlankThread();
    setThreads([blank]);
    setActiveThreadId(blank.id);
    setSettings(DEFAULT_SETTINGS);
    setPersonalization(DEFAULT_PERSONALIZATION);
    setCustomCharacters([]);
  };

  const handleConfirmPlanChange = async (planId: PlanId, billingCycle: BillingCycle) => {
    userInteractedThreadRef.current = true;
    if (!user) {
      openSignInPrompt('Sign in with Google to update your subscription plan.');
      return;
    }
    const { newQuota, invoice } = await updateCloudPlanWithInvoice({
      uid: user.uid,
      planId,
      billingCycle,
    });
    setProfile((prev) =>
      prev
        ? {
          ...prev,
          planId,
          billingCycle,
          subscriptionStatus: 'active',
          messageQuota: newQuota,
        }
        : prev,
    );
    setInvoices((prev) => [invoice, ...prev]);
  };

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(false);
  useDesktopGlass();
  const appRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const root = appRootRef.current;
      if (!root) return;
      if (window.innerWidth >= 768) {
        if (root.style.height) root.style.height = '';
        return;
      }
      const keyboardLikelyOpen = window.innerHeight - vv.height > 12;
      const nextHeight = keyboardLikelyOpen ? `${Math.round(vv.height)}px` : '';
      if (root.style.height !== nextHeight) {
        root.style.height = nextHeight;
      }
      if (keyboardLikelyOpen && window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, []);

  const navItems: Array<{ id: TabId; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'roleplay', label: 'Roleplay', icon: Clapperboard },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];
  const activeTabLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Chat';
  const isOnEmptyNewChat =
    activeTab === 'chat' &&
    Boolean(activeThread) &&
    activeThread!.messages.length === 0 &&
    (activeThread!.messageCount ?? 0) === 0;

  return (
    <MotionConfig reducedMotion="user">
      {cursor.visible && cursor.enabled && <div className="smooth-cursor-active"><SmoothCursor /></div>}
      <div
        ref={appRootRef}
        className="relative h-dvh flex flex-col bg-[#F4F2FA] dark:bg-[#08070D] text-[#14111E] dark:text-[#F4F2FA] overflow-hidden"
      >
        {/* Subtle Apple-grade Atmospheric Light Field for Frosted Glass Refraction */}
        <div className="pointer-events-none fixed inset-x-0 top-0 h-[100lvh] overflow-hidden" aria-hidden="true">
          <div className="absolute -top-[18%] -left-[8%] w-[55vw] h-[55vw] max-w-[680px] max-h-[680px] rounded-full bg-[#DDD6FE]/55 dark:bg-[#4C1D95]/22 blur-[110px]" />
          <div className="absolute top-[28%] -right-[12%] w-[48vw] h-[48vw] max-w-[600px] max-h-[600px] rounded-full bg-[#E9D5FF]/45 dark:bg-[#5B21B6]/18 blur-[120px]" />
          <div className="absolute -bottom-[20%] left-[25%] w-[45vw] h-[45vw] max-w-[540px] max-h-[540px] rounded-full bg-[#E0E7FF]/45 dark:bg-[#312E81]/18 blur-[110px]" />
        </div>

        {/* Mobile Top Edge Fade-Out Scrim (covers gap above floating glass header without muting glass) */}
        <div
          aria-hidden="true"
          className="md:hidden pointer-events-none fixed top-0 inset-x-0 h-7 vesper-top-scrim z-20"
        />

        {/* Floating Glass Header on mobile, full-width frosted Glass Header on PC */}
        <header className="vesper-header absolute top-1.5 md:top-0 inset-x-3 md:inset-x-0 shrink-0 h-12 md:h-14 flex items-center justify-between gap-2 md:gap-6 px-3.5 sm:px-6 rounded-2xl md:rounded-none ios-glass border md:border-0 md:border-b z-30">
          {/* Zone 1: Brand Title + Drawer Trigger */}
          <div className="flex items-center gap-2 min-w-0">
            {!(HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay' && rpAgeVerified) && (
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                    if (activeTab !== 'chat') {
                      setActiveTab('chat');
                      setDesktopSidebarOpen(true);
                    } else {
                      setDesktopSidebarOpen((prev) => !prev);
                    }
                  } else {
                    setMobileDrawerOpen(true);
                  }
                }}
                aria-label="Toggle navigation and conversations drawer"
                title="Toggle sidebar"
                className={`min-h-[38px] min-w-[38px] -ml-1.5 flex items-center justify-center rounded-xl text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors shrink-0 ${activeTab === 'chat' ? '' : 'lg:hidden'
                  }`}
              >
                <SidebarSlideIcon className="w-5 h-5" />
              </button>
            )}
            <div className="flex items-baseline gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className="text-lg leading-none font-display font-bold tracking-tight text-[#14111E] dark:text-[#F4F2FA] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
              >
                Vesper
              </button>
              {activeTab !== 'chat' && (
                <span className="inline-flex items-baseline gap-1 text-[13px] leading-none font-medium text-[#645E78] dark:text-[#9E97B5] whitespace-nowrap shrink-0">
                  <span aria-hidden="true" className="opacity-45">/</span>
                  <span className="text-[#5B21B6] dark:text-[#C4B5FD]">{activeTabLabel}</span>
                </span>
              )}
            </div>
          </div>

          {/* Zone 2: Spacer (PC navigation lives in Sidebar & Settings) */}
          <div className="hidden md:block md:flex-1" aria-hidden="true" />

          {/* Zone 3: Notification Bell (Chat only) + Single Primary Action */}
          <div className="shrink-0 flex items-center gap-1.5 md:gap-2">
            {activeTab === 'chat' && (
              <NotificationBell
                notifications={notifications}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onDismiss={handleDismissNotification}
              />
            )}
            {activeTab === 'billing' || (activeTab === 'settings' && settingsPage !== 'root') ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => {
                  if (activeTab === 'billing') {
                    setSettingsPage('root');
                    setActiveTab('settings');
                  } else {
                    setSettingsPage('root');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.09] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
                <span>Back to Settings</span>
              </motion.button>
            ) : activeTab === 'roleplay' && rpAgeVerified && activeRpThread ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setActiveRpThreadId(null);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.09] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
                <span>Back to Roleplay</span>
              </motion.button>
            ) : activeTab === 'settings' ||
              (HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay') ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => {
                  resetPrismIntro();
                  setMobileDrawerOpen(false);
                  setActiveRpThreadId(null);
                  handleNewThread();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.09] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
                <span>Back to Chat</span>
              </motion.button>
            ) : (
              <motion.button
                type="button"
                disabled={isOnEmptyNewChat}
                whileHover={isOnEmptyNewChat ? undefined : { scale: 1.03 }}
                whileTap={isOnEmptyNewChat ? undefined : { scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => handleNewThread()}
                className={`inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${isOnEmptyNewChat
                  ? 'bg-black/[0.05] dark:bg-white/[0.07] text-[#8E87A3] dark:text-[#645E78] cursor-default opacity-75'
                  : 'ios-plum-button text-white'
                  }`}
              >
                <Plus className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
                <span>New Chat</span>
              </motion.button>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="relative flex-1 min-h-0 flex overflow-hidden">
          {activeThread && !(HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay' && rpAgeVerified) && (
            <Sidebar
              threads={generalThreads}
              activeThreadId={activeThread.id}
              activeTab={activeTab === 'roleplay' && !rpAgeVerified ? 'chat' : activeTab}
              profile={profile}
              isSignedIn={Boolean(user)}
              authReady={authReady}
              onSelectTab={(tab) => {
                if (tab === 'roleplay') {
                  setActiveRpThreadId(null);
                }
                if (tab === 'settings') {
                  setSettingsPage('root');
                }
                setActiveTab(tab);
              }}
              onSelectThread={(id) => {
                userInteractedThreadRef.current = true;
                setThreads((prev) =>
                  prev.filter(
                    (t) =>
                      t.id === id ||
                      isRoleplayThread(t) ||
                      t.messages.length > 0 ||
                      (t.messageCount ?? 0) > 0,
                  ),
                );
                setActiveThreadId(id);
                setActiveTab('chat');
              }}
              onNewThread={() => handleNewThread()}
              onTogglePin={handleTogglePinThread}
              onDeleteThread={handleDeleteThread}
              onOpenSettings={() => {
                setSettingsPage('root');
                setActiveTab('settings');
              }}
              onRequireSignIn={openSignInPrompt}
              onSignOut={handleSignOut}
              mobileOpen={mobileDrawerOpen}
              desktopOpen={activeTab === 'chat' && desktopSidebarOpen}
              isOnEmptyNewChat={isOnEmptyNewChat}
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
          )}

          <AnimatePresence mode="wait" initial={false}>
            {(activeTab === 'chat' || (activeTab === 'roleplay' && !rpAgeVerified)) && activeThread && (
              <motion.div
                key="tab-chat"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: VESPER_EASE }}
                className="relative flex-1 min-w-0 h-full"
              >
                <AnimatePresence>
                  {isOnEmptyNewChat && (
                    <NewChatBackground key="glyphs" lightMode={settings.theme !== 'dark'} />
                  )}
                </AnimatePresence>
                <ChatView
                  thread={activeThread}
                  activeWrap={activeWrap}
                  activeStory={null}
                  nickname={personalization.nickname}
                  birthday={personalization.birthday}
                  birthdayReward={personalization.birthdayReward}
                  deepPassesRemaining={deepPassesRemaining}
                  onClaimBirthdayReward={handleClaimBirthdayReward}
                  settings={settings}
                  isStreaming={isStreaming}
                  loadingMessages={loadingMessages}
                  planId={activePlanId}
                  messagesUsed={user ? messagesUsed : guestQuota.used}
                  messageQuota={user ? effectiveUserQuota : effectiveGuestQuota}
                  isSignedIn={Boolean(user)}
                  authReady={authReady}
                  getIdToken={getIdToken}
                  onRequireSignIn={openSignInPrompt}
                  onOpenBilling={() => setActiveTab('billing')}
                  onOpenRoleplay={() => {
                    setActiveRpThreadId(null);
                    setActiveTab('roleplay');
                  }}
                  onSendMessage={handleSendMessage}
                  onRedoDebate={handleRedoDebate}
                  onStopStreaming={handleStopStreaming}
                  onRegenerateLast={handleRegenerateLast}
                  onEditMessage={handleEditMessage}
                  onSwitchBranch={handleSwitchBranch}
                  onChangeMode={handleChangeThreadMode}
                  onChangeEffort={handleChangeEffort}
                />
              </motion.div>
            )}

            {activeTab === 'roleplay' && rpAgeVerified && (
              <motion.div
                key="tab-roleplay"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: VESPER_EASE }}
                className="flex-1 min-w-0 h-full"
              >
                <RoleplayView
                  customCharacters={customCharacters}
                  rpThreads={rpThreads}
                  activeRpThread={activeRpThread}
                  planId={activePlanId}
                  onStartStory={handleStartRoleplayStory}
                  onResumeRpThread={(id) => setActiveRpThreadId(id)}
                  onDeleteRpThread={handleDeleteThread}
                  onExitRpThread={() => setActiveRpThreadId(null)}
                  onCreateCharacter={handleCreateCharacter}
                  onDeleteCharacter={handleDeleteCharacter}
                  onOpenBilling={() => setActiveTab('billing')}
                  renderRpChat={(rpThread) => {
                    const story =
                      allStories.find(
                        (s) => s.id === (rpThread.storyId ?? rpThread.wrapId),
                      ) ?? null;
                    return (
                      <ChatView
                        thread={rpThread}
                        activeWrap={activeWrap}
                        activeStory={story}
                        nickname={personalization.nickname}
                        birthday={personalization.birthday}
                        birthdayReward={personalization.birthdayReward}
                        deepPassesRemaining={deepPassesRemaining}
                        onClaimBirthdayReward={handleClaimBirthdayReward}
                        settings={settings}
                        isStreaming={isStreaming}
                        loadingMessages={loadingMessages}
                        planId={activePlanId}
                        messagesUsed={user ? messagesUsed : guestQuota.used}
                        messageQuota={user ? effectiveUserQuota : effectiveGuestQuota}
                        isSignedIn={Boolean(user)}
                        authReady={authReady}
                        getIdToken={getIdToken}
                        onRequireSignIn={openSignInPrompt}
                        onOpenBilling={() => setActiveTab('billing')}
                        onOpenRoleplay={() => setActiveRpThreadId(null)}
                        onResetRoleplay={story ? () => handleStartRoleplayStory(story, true) : undefined}
                        onSendMessage={handleSendMessage}
                        onStopStreaming={handleStopStreaming}
                        onRegenerateLast={handleRegenerateLast}
                        onEditMessage={handleEditMessage}
                        onSwitchBranch={handleSwitchBranch}
                        onChangeMode={handleChangeThreadMode}
                        onChangeEffort={handleChangeEffort}
                      />
                    );
                  }}
                />
              </motion.div>
            )}

            {activeTab === 'billing' && (
              <motion.div
                key="tab-billing"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: VESPER_EASE }}
                className="flex-1 min-w-0 h-full"
              >
                <BillingView
                  profile={profile}
                  invoices={invoices}
                  customWrapCount={customCharacters.length}
                  loadingCloud={loadingCloud}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={openSignInPrompt}
                  onConfirmPlanChange={handleConfirmPlanChange}
                />
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key="tab-settings"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: VESPER_EASE }}
                className="flex-1 min-w-0 h-full"
              >
                <SettingsView
                  cursor={cursor}
                  page={settingsPage}
                  onChangePage={setSettingsPage}
                  settings={settings}
                  personalization={personalization}
                  threads={threads}
                  profile={profile}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={openSignInPrompt}
                  onSignOut={handleSignOut}
                  onOpenBilling={() => setActiveTab('billing')}
                  onUpdateSettings={handleUpdateSettings}
                  onUpdatePersonalization={handleUpdatePersonalization}
                  onResetWorkspace={handleResetWorkspace}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Google Sign-In Gate Sheet */}
        <AuthSheet
          open={authSheetOpen}
          onClose={() => setAuthSheetOpen(false)}
          onSignInWithGoogle={signInWithGoogle}
          signingIn={signingIn}
          authError={authError}
          reason={authReason}
        />

        {/* One-Time Per-Account / Incognito Roleplay Age Gate */}
        <AnimatePresence>
          {activeTab === 'roleplay' && !rpAgeVerified && (
            <div
              className="fixed inset-0 z-[70] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="rp-age-gate-title"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: VESPER_EASE }}
                className="fixed inset-0 bg-[#14111E]/25 dark:bg-black/50 backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.92, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 8 }}
                transition={VESPER_BOUNCE_SPRING}
                className="relative z-10 w-full max-w-md rounded-[28px] ios-glass-composer border p-6 shadow-2xl space-y-5"
              >
                <div className="flex items-start gap-3.5">
                  {SHOW_RP_AGE_GATE_ICON && (
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/15 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2
                        id="rp-age-gate-title"
                        className="text-lg font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight"
                      >
                        Roleplay Theater
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300 border border-amber-500/25">
                        18+
                      </span>
                    </div>
                    <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                      {user ? `Account verification · ${user.email || user.displayName}` : 'Incognito session verification'}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.08] p-3.5 space-y-2 text-[13px] text-[#4A4361] dark:text-[#C5BEDB] leading-relaxed">
                  <p>
                    Roleplay Theater features fictional AI-driven characters and dramatic, mature storytelling themes.
                  </p>
                  <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                    All characters and scenarios are fictional. By continuing, you confirm you meet the age requirement and understand AI responses are generated dynamically.
                  </p>
                </div>

                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rpAgeChecked}
                    onChange={(e) => setRpAgeChecked(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-[#6D28D9] cursor-pointer shrink-0"
                  />
                  <span className="text-xs sm:text-[13px] text-[#14111E] dark:text-[#F4F2FA] leading-snug">
                    I confirm I am 18 years or older and agree to the Roleplay Theater guidelines.
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    transition={VESPER_BOUNCE_SPRING}
                    onClick={() => {
                      setActiveRpThreadId(null);
                      setActiveTab('chat');
                    }}
                    className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.08] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.13] transition-colors"
                  >
                    Go Back
                  </motion.button>
                  <motion.button
                    type="button"
                    disabled={!rpAgeChecked}
                    whileHover={rpAgeChecked ? { scale: 1.02 } : undefined}
                    whileTap={rpAgeChecked ? { scale: 0.96 } : undefined}
                    transition={VESPER_BOUNCE_SPRING}
                    onClick={() => {
                      try {
                        window.localStorage.setItem(getRpAgeGateKey(user?.uid), '1');
                      } catch {
                        // Ignore storage errors
                      }
                      setRpAgeVerified(true);
                      handleUpdatePersonalization({ rpAgeVerified: true });
                      setMobileDrawerOpen(false);
                    }}
                    className={`px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold transition-colors ${rpAgeChecked
                      ? 'ios-plum-button text-white'
                      : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#8E87A3] dark:text-[#645E78] cursor-not-allowed'
                      }`}
                  >
                    Enter Roleplay Theater
                  </motion.button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig >
  );
}
