import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { VESPER_BOUNCE_SPRING, VESPER_EASE, VESPER_SPRING } from './utils/motion';
import {
  ArrowLeft,
  Clapperboard,
  CreditCard,
  MessageSquare,
  Plus,
  Settings as SettingsIcon,
} from 'lucide-react';
import { SidebarSlideIcon } from './components/WrapIcon';
import type {
  AppSettings,
  BillingCycle,
  ChatMessage,
  ChatThread,
  MessageAttachment,
  PersonalizationPrefs,
  PlanId,
  ReasoningMode,
  RoleplayStory,
  TabId,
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
import { ChatView } from './components/ChatView';
import { RoleplayView } from './components/RoleplayView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';

/**
 * /redorp — EXPERIMENTAL ISOLATED ROLEPLAY MODE
 * Flip `HIDE_SIDEBAR_ON_ROLEPLAY = false` to restore the sidebar trigger & drawer in Roleplay.
 */
const HIDE_SIDEBAR_ON_ROLEPLAY = true;

const STORAGE_KEYS = {
  threads: 'vesper.threads.v1',
  incognitoThreads: 'vesper.incognito.threads.v1',
  cloudThreadsCache: 'vesper.cloudThreads.v1',
  lastUid: 'vesper.lastUid.v1',
  wraps: 'vesper.wraps.v1',
  rpCharacters: 'vesper.rpCharacters.v1',
  personalization: 'vesper.personalization.v1',
  settings: 'vesper.settings.v1',
  theme: 'vesper.theme.v1',
  activeThreadId: 'vesper.activeThread.v1',
};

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

  const [settings, setSettings] = useState<AppSettings>(() =>
    loadJson<AppSettings>(STORAGE_KEYS.settings, DEFAULT_SETTINGS),
  );
  const [personalization, setPersonalization] = useState<PersonalizationPrefs>(() =>
    loadJson<PersonalizationPrefs>(STORAGE_KEYS.personalization, DEFAULT_PERSONALIZATION),
  );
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
  const [activeRpThreadId, setActiveRpThreadId] = useState<string | null>(null);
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
      window.localStorage.setItem(STORAGE_KEYS.personalization, JSON.stringify(personalization));
    } catch {
      // Ignore quota errors
    }
  }, [personalization]);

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
                const byId = new Map<string, ChatThread>();
                for (const st of serverThreads) {
                  syncedThreadIdsRef.current.add(st.id);
                  byId.set(st.id, st);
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
            .then((data: { settings?: Partial<AppSettings>; personalization?: Partial<PersonalizationPrefs> } | null) => {
              if (cancelled || !data) return;
              if (data.settings && Object.keys(data.settings).length > 0) {
                setSettings((prev) => ({ ...prev, ...data.settings }));
              }
              if (data.personalization && Object.keys(data.personalization).length > 0) {
                setPersonalization((prev) => ({ ...prev, ...data.personalization }));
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
        setSettings(account.settings);

        const cloudInvoices = await fetchUserInvoices(user.uid);
        if (cancelled) return;
        setInvoices(cloudInvoices);

        unsubs.push(
          subscribeUserAccount(
            user.uid,
            (next) => {
              if (cancelled) return;
              setProfile(next.profile);
              setSettings(next.settings);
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
    setThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, pinned: updated.pinned } : t)),
    );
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
    if (!canUseReasoningMode(activePlanId, mode)) {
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
          systemInstruction: (() => {
            const story = allStories.find(
              (s) => s.id === (threadWithUser.storyId ?? threadWithUser.wrapId),
            );
            return story
              ? buildRoleplayInstruction(story, personalization)
              : buildGeneralChatInstruction(personalization);
          })(),
          mode: threadWithUser.mode,
          stream: settings.streamResponses,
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
      let doneMeta: { model?: string; latencyMs?: number } | null = null;
      let deltaRafId = 0;

      const flushDelta = () => {
        deltaRafId = 0;
        const snapshot = accumulated;
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadWithUser.id
              ? {
                ...t,
                messages: t.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: snapshot } : m,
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
                type: 'delta' | 'done' | 'error';
                text?: string;
                model?: string;
                latencyMs?: number;
                error?: string;
                guestQuota?: GuestQuotaStatus;
              };

              if (event.type === 'delta' && event.text) {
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
      if (guestQuota.remaining <= 0) {
        openSignInPrompt('Incognito Chat quota reached (10/10 text messages in 24h). Sign in with Google for 50 free messages/month!');
        return;
      }
    }

    if (profile && !canSendMessage(profile.messagesUsed, profile.messageQuota)) {
      setActiveTab('billing');
      return;
    }

    const safeMode: ReasoningMode = canUseReasoningMode(activePlanId, baseThread.mode)
      ? baseThread.mode
      : 'balanced';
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

  const handleSendMessage = (text: string, attachment?: MessageAttachment) => {
    if (!visibleThread || !activeWrap) return;
    sendToThread(visibleThread, activeWrap, text, attachment);
  };

  const handleRegenerateLast = () => {
    if (!visibleThread || isStreaming) return;
    userInteractedThreadRef.current = true;
    if (!user) {
      openSignInPrompt('Sign in with Google to regenerate responses.');
      return;
    }
    if (profile && !canSendMessage(profile.messagesUsed, profile.messageQuota)) {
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

  const handleStartRoleplayStory = (story: RoleplayStory) => {
    userInteractedThreadRef.current = true;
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
      ...prev.filter(
        (t) => isRoleplayThread(t) || t.messages.length > 0 || (t.messageCount ?? 0) > 0,
      ),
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

  const handleUpdatePersonalization = (partial: Partial<PersonalizationPrefs>) => {
    setPersonalization((prev) => {
      const next = { ...prev, ...partial };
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
    setSettings((prev) => {
      const next = { ...prev, ...partial };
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
      return next;
    });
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

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileViewportHeight, setMobileViewportHeight] = useState<number | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      if (window.innerWidth >= 768) {
        setMobileViewportHeight(null);
        return;
      }
      const keyboardLikelyOpen = window.innerHeight - vv.height > 110;
      setMobileViewportHeight(keyboardLikelyOpen ? Math.round(vv.height) : null);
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
      <div
        style={mobileViewportHeight ? { height: `${mobileViewportHeight}px` } : undefined}
        className="relative h-dvh flex flex-col bg-[#F4F2FA] dark:bg-[#08070D] text-[#14111E] dark:text-[#F4F2FA] overflow-hidden"
      >
        {/* Subtle Apple-grade Atmospheric Light Field for Frosted Glass Refraction */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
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
        <header className="absolute top-2.5 md:top-0 inset-x-3 md:inset-x-0 shrink-0 h-12 md:h-14 flex items-center justify-between gap-2 md:gap-6 px-3.5 sm:px-6 rounded-2xl md:rounded-none ios-glass border md:border-0 md:border-b shadow-[0_8px_32px_rgba(36,18,82,0.09)] dark:shadow-[0_10px_36px_rgba(0,0,0,0.45)] z-30">
          {/* Zone 1: Brand Title + Drawer Trigger */}
          <div className="flex items-center gap-2 min-w-0">
            {!(HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay') && (
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                    if (activeTab !== 'chat') {
                      setActiveTab('chat');
                      setDesktopSidebarOpen(true);
                    } else {
                      setMobileDrawerOpen(true);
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

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {activeTab === 'billing' ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.09] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
                <span>Back to Settings</span>
              </motion.button>
            ) : activeTab === 'settings' ||
              (HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay') ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => {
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
        {activeThread && !(HIDE_SIDEBAR_ON_ROLEPLAY && activeTab === 'roleplay') && (
          <Sidebar
            threads={generalThreads}
            activeThreadId={activeThread.id}
            activeTab={activeTab}
            profile={profile}
            isSignedIn={Boolean(user)}
            authReady={authReady}
            onSelectTab={(tab) => {
              if (tab === 'roleplay') {
                setActiveRpThreadId(null);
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
            onOpenSettings={() => setActiveTab('settings')}
            onRequireSignIn={openSignInPrompt}
            onSignOut={handleSignOut}
            mobileOpen={mobileDrawerOpen}
            desktopOpen={activeTab === 'chat' && desktopSidebarOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {activeTab === 'chat' && activeThread && (
            <motion.div
              key="tab-chat"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: VESPER_EASE }}
              className="flex-1 min-w-0 h-full"
            >
              <ChatView
                thread={activeThread}
                activeWrap={activeWrap}
                activeStory={null}
                nickname={personalization.nickname}
                settings={settings}
                isStreaming={isStreaming}
                loadingMessages={loadingMessages}
                planId={activePlanId}
                messagesUsed={user ? messagesUsed : guestQuota.used}
                messageQuota={user ? messageQuota : guestQuota.limit}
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
                onStopStreaming={handleStopStreaming}
                onRegenerateLast={handleRegenerateLast}
                onChangeMode={handleChangeThreadMode}
              />
            </motion.div>
          )}

          {activeTab === 'roleplay' && (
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
                      settings={settings}
                      isStreaming={isStreaming}
                      loadingMessages={loadingMessages}
                      planId={activePlanId}
                      messagesUsed={user ? messagesUsed : guestQuota.used}
                      messageQuota={user ? messageQuota : guestQuota.limit}
                      isSignedIn={Boolean(user)}
                      authReady={authReady}
                      getIdToken={getIdToken}
                      onRequireSignIn={openSignInPrompt}
                      onOpenBilling={() => setActiveTab('billing')}
                      onOpenRoleplay={() => setActiveRpThreadId(null)}
                      onSendMessage={handleSendMessage}
                      onStopStreaming={handleStopStreaming}
                      onRegenerateLast={handleRegenerateLast}
                      onChangeMode={handleChangeThreadMode}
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
    </div>
    </MotionConfig >
  );
}
