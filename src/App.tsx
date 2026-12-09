import { useEffect, useRef, useState } from 'react';
import {
  CreditCard,
  Layers,
  MessageSquare,
  Plus,
  Settings as SettingsIcon,
  Sliders,
} from 'lucide-react';
import { SidebarSlideIcon } from './components/WrapIcon';
import type {
  AppSettings,
  BillingCycle,
  ChatMessage,
  ChatThread,
  MessageAttachment,
  PlanId,
  ReasoningMode,
  TabId,
  WrapPersona,
} from './types';
import {
  DEFAULT_SETTINGS,
  DEFAULT_WRAPS,
  appendMessageToThread,
  createThread,
} from './utils/wraps';
import { canCreateCustomWrap, canSendMessage, canUseReasoningMode } from './utils/billing';
import { useAuth } from './contexts/AuthContext';
import {
  createCloudWrap,
  deleteCloudThread,
  deleteCloudWrap,
  ensureUserAccount,
  fetchUserInvoices,
  persistCloudExchange,
  subscribeThreadMessages,
  subscribeUserAccount,
  subscribeUserThreads,
  subscribeUserWraps,
  updateCloudPlanWithInvoice,
  updateCloudSettings,
  updateCloudThreadMeta,
  updateCloudWrap,
} from './lib/cloudStore';
import { AuthSheet } from './components/AuthSheet';
import {
  fetchGuestStatus,
  getBrowserFingerprint,
  type GuestQuotaStatus,
} from './lib/guestFingerprint';
import { BillingView } from './components/BillingView';
import { ChatView } from './components/ChatView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { StudioView } from './components/StudioView';
import { WrapsView } from './components/WrapsView';

const STORAGE_KEYS = {
  threads: 'vesper.threads.v1',
  incognitoThreads: 'vesper.incognito.threads.v1',
  wraps: 'vesper.wraps.v1',
  settings: 'vesper.settings.v1',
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
  const [wraps, setWraps] = useState<WrapPersona[]>(() => {
    const saved = loadJson<WrapPersona[] | null>(STORAGE_KEYS.wraps, null);
    if (!saved) return DEFAULT_WRAPS;
    const custom = saved.filter((w) => w.isCustom);
    return [...custom, ...DEFAULT_WRAPS];
  });
  const [threads, setThreads] = useState<ChatThread[]>(() => {
    const saved = loadJson<ChatThread[] | null>(STORAGE_KEYS.incognitoThreads, null);
    return saved && saved.length > 0 ? saved : [createGuestBlankThread()];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const savedId = window.localStorage.getItem(STORAGE_KEYS.activeThreadId);
    return savedId || '';
  });
  const [activeTab, setActiveTab] = useState<TabId>('chat');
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

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];

  useEffect(() => {
    if (activeThread && activeThread.id !== activeThreadId) {
      setActiveThreadId(activeThread.id);
    }
  }, [activeThread, activeThreadId]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Persist local preview state only when signed out
  useEffect(() => {
    if (user) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings, user]);

  useEffect(() => {
    if (user) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.wraps, JSON.stringify(wraps));
    } catch {
      // Ignore quota errors
    }
  }, [wraps, user]);

  // Sync server-enforced guest quota (10 text messages / 24h) when signed out
  useEffect(() => {
    if (user) return;
    let cancelled = false;
    void fetchGuestStatus().then((status) => {
      if (!cancelled) setGuestQuota(status);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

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
    if (activeThread?.id) {
      try {
        const scopedKey = user
          ? `${STORAGE_KEYS.activeThreadId}:${user.uid}`
          : STORAGE_KEYS.activeThreadId;
        window.localStorage.setItem(scopedKey, activeThread.id);
      } catch {
        // Ignore quota errors
      }
    }
  }, [activeThread?.id, user]);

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
                for (const st of serverThreads) byId.set(st.id, st);
                for (const pt of prev) {
                  if (pt.messages.length > 0 && !byId.has(pt.id)) {
                    byId.set(pt.id, pt);
                  }
                }
                return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
              });
              if (savedAccountThreadId && serverThreads.some((t) => t.id === savedAccountThreadId)) {
                setActiveThreadId(savedAccountThreadId);
              } else {
                setActiveThreadId(serverThreads[0].id);
              }
            })
            .catch(() => {
              // Ignore transient server fetch error
            });

          void fetch('/api/audit', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'X-Guest-Fingerprint': getBrowserFingerprint(),
            },
            body: JSON.stringify({ action: 'SIGN_IN', detail: user.email || user.uid }),
          }).catch(() => {});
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

        unsubs.push(
          subscribeUserWraps(
            user.uid,
            (cloudWraps) => {
              if (cancelled) return;
              setWraps([...cloudWraps, ...DEFAULT_WRAPS]);
            },
            (err) => console.error('Wraps sync error:', err),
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
                      messages: existing.messages,
                      messagesLoaded: true,
                    };
                  }
                  return ct;
                });

                // Keep any unsynced local/server-DB threads so history is never dropped
                const localUnsynced = prev.filter(
                  (t) =>
                    !cloudIds.has(t.id) &&
                    (t.messages.length > 0 || t.messagesLoaded === true),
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
                if (cloudThreads.length > 0) {
                  const preferred =
                    savedAccountThreadId &&
                    cloudThreads.some((t) => t.id === savedAccountThreadId)
                      ? savedAccountThreadId
                      : cloudThreads[0].id;
                  setActiveThreadId(preferred);
                }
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

  // Real-time message sync for the active cloud thread
  useEffect(() => {
    if (!user || !activeThread?.id) {
      return;
    }

    const threadId = activeThread.id;
    if (!syncedThreadIdsRef.current.has(threadId)) {
      return;
    }

    let cancelled = false;
    if (activeThread.messagesLoaded === false) {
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
  }, [user, activeThread?.id]);

  const activeWrap = wraps.find((w) => w.id === activeThread?.wrapId) ?? wraps[0];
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
    } catch {
      // Ignore storage errors
    }
    const blank = createGuestBlankThread();
    setWraps(DEFAULT_WRAPS);
    setThreads([blank]);
    setActiveThreadId(blank.id);
    setSettings(DEFAULT_SETTINGS);
    setActiveTab('chat');
  };

  const handleNewThread = (wrapId?: string) => {
    const targetWrap = wraps.find((w) => w.id === wrapId) ?? activeWrap;
    const desiredMode = targetWrap.defaultMode ?? settings.defaultMode;
    const safeMode: ReasoningMode = canUseReasoningMode(activePlanId, desiredMode)
      ? desiredMode
      : 'balanced';
    const fresh = createThread(targetWrap, safeMode);
    fresh.messagesLoaded = true;
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setActiveTab('chat');
  };

  const handleTogglePinThread = (threadId: string) => {
    let updated: ChatThread | undefined;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== threadId) return t;
        updated = { ...t, pinned: !t.pinned };
        return updated;
      }),
    );
    if (user && updated && syncedThreadIdsRef.current.has(threadId)) {
      void updateCloudThreadMeta(user.uid, updated);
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
        }).catch(() => {});
      });
    }

    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createThread(wraps[0], settings.defaultMode);
        fresh.messagesLoaded = true;
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(remaining[0].id);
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
    if (!activeThread) return;
    if (!canUseReasoningMode(activePlanId, mode)) {
      setActiveTab('billing');
      return;
    }
    let updated: ChatThread | undefined;
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThread.id) return t;
        updated = { ...t, mode };
        return updated;
      }),
    );
    if (user && updated && syncedThreadIdsRef.current.has(activeThread.id)) {
      void updateCloudThreadMeta(user.uid, updated);
    }
  };

  const commitCloudExchange = async (params: {
    threadSnapshot: ChatThread;
    userMsg?: ChatMessage;
    assistantMsg: ChatMessage;
  }) => {
    if (!user || !profile) return;
    const ensureCreated = !syncedThreadIdsRef.current.has(params.threadSnapshot.id);
    const nextUsed = Math.min(profile.messageQuota, profile.messagesUsed + 1);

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
          systemInstruction: targetWrap.systemInstruction,
          mode: threadWithUser.mode,
          stream: settings.streamResponses,
          threadId: threadWithUser.id,
          threadTitle: threadWithUser.title,
          wrapId: targetWrap.id,
          wrapName: targetWrap.name,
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
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadWithUser.id
                    ? {
                      ...t,
                      messages: t.messages.map((m) =>
                        m.id === assistantMsgId
                          ? { ...m, text: accumulated }
                          : m,
                      ),
                    }
                    : t,
                ),
              );
            } else if (event.type === 'done') {
              doneMeta = { model: event.model, latencyMs: event.latencyMs };
              if (event.guestQuota) {
                setGuestQuota(event.guestQuota);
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

      if (doneMeta && accumulated) {
        const completedAssistant: ChatMessage = {
          ...assistantPlaceholder,
          text: accumulated,
          model: doneMeta.model,
          latencyMs: doneMeta.latencyMs,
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
    if (!activeThread || !activeWrap) return;
    sendToThread(activeThread, activeWrap, text, attachment);
  };

  const handleRegenerateLast = () => {
    if (!activeThread || isStreaming) return;
    if (!user) {
      openSignInPrompt('Sign in with Google to regenerate responses.');
      return;
    }
    if (profile && !canSendMessage(profile.messagesUsed, profile.messageQuota)) {
      setActiveTab('billing');
      return;
    }

    const lastIdx = activeThread.messages.length - 1;
    const lastMsg = activeThread.messages[lastIdx];
    const baseMessages =
      lastMsg && lastMsg.role === 'assistant'
        ? activeThread.messages.slice(0, lastIdx)
        : activeThread.messages;
    if (baseMessages.length === 0) return;

    const assistantMsgId = `msg-a-${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      text: '',
      createdAt: Date.now(),
      mode: activeThread.mode,
    };

    const threadForApi: ChatThread = {
      ...activeThread,
      messages: baseMessages,
    };
    const updatedThread: ChatThread = {
      ...activeThread,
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
  };

  const handleRunTemplateInChat = (wrapId: string, prompt: string) => {
    if (!user) {
      openSignInPrompt('Sign in with Google to launch Prompt Studio runs.');
      return;
    }
    const targetWrap = wraps.find((w) => w.id === wrapId) ?? wraps[0];
    const safeMode: ReasoningMode = canUseReasoningMode(activePlanId, settings.defaultMode)
      ? settings.defaultMode
      : 'balanced';
    const fresh = createThread(targetWrap, safeMode);
    fresh.messagesLoaded = true;
    setActiveThreadId(fresh.id);
    setActiveTab('chat');
    sendToThread(fresh, targetWrap, prompt);
  };

  const handleCreateWrap = (wrap: WrapPersona) => {
    const customCount = wraps.filter((w) => w.isCustom).length;
    if (!canCreateCustomWrap(activePlanId, customCount)) {
      setActiveTab('billing');
      return;
    }
    setWraps((prev) => [wrap, ...prev]);
    if (user) {
      void createCloudWrap(user.uid, wrap);
    }
  };

  const handleTogglePinWrap = (wrapId: string) => {
    let updatedCustom: WrapPersona | undefined;
    setWraps((prev) =>
      prev.map((w) => {
        if (w.id !== wrapId) return w;
        const next = { ...w, pinned: !w.pinned };
        if (next.isCustom) updatedCustom = next;
        return next;
      }),
    );
    if (user && updatedCustom) {
      void updateCloudWrap(user.uid, updatedCustom);
    }
  };

  const handleDeleteWrap = (wrapId: string) => {
    setWraps((prev) => prev.filter((w) => w.id !== wrapId));
    if (user) {
      void deleteCloudWrap(user.uid, wrapId);
    }
  };

  const handleUpdateSettings = (partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      if (user) {
        void updateCloudSettings(user.uid, next);
      }
      return next;
    });
  };

  const handleResetWorkspace = () => {
    const blank = createGuestBlankThread();
    setWraps(DEFAULT_WRAPS);
    setThreads([blank]);
    setActiveThreadId(blank.id);
    setSettings(DEFAULT_SETTINGS);
  };

  const handleConfirmPlanChange = async (planId: PlanId, billingCycle: BillingCycle) => {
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
  const edgeSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const navItems: Array<{ id: TabId; label: string; icon: typeof MessageSquare }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'wraps', label: 'Wraps', icon: Layers },
    { id: 'studio', label: 'Studio', icon: Sliders },
    { id: 'billing', label: 'Billing', icon: CreditCard },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <div className="relative h-dvh flex flex-col bg-[#F4F2FA] dark:bg-[#08070D] text-[#14111E] dark:text-[#F4F2FA] overflow-hidden">
      {/* Subtle Apple-grade Atmospheric Light Field for Frosted Glass Refraction */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-[18%] -left-[8%] w-[55vw] h-[55vw] max-w-[680px] max-h-[680px] rounded-full bg-[#DDD6FE]/55 dark:bg-[#4C1D95]/22 blur-[110px]" />
        <div className="absolute top-[28%] -right-[12%] w-[48vw] h-[48vw] max-w-[600px] max-h-[600px] rounded-full bg-[#E9D5FF]/45 dark:bg-[#5B21B6]/18 blur-[120px]" />
        <div className="absolute -bottom-[20%] left-[25%] w-[45vw] h-[45vw] max-w-[540px] max-h-[540px] rounded-full bg-[#E0E7FF]/45 dark:bg-[#312E81]/18 blur-[110px]" />
      </div>

      {/* Mobile Top Fade-Out Scrim behind the floating glass header */}
      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none fixed top-0 inset-x-0 h-16 bg-gradient-to-b from-[#F4F2FA]/90 via-[#F4F2FA]/40 to-transparent dark:from-[#08070D]/90 dark:via-[#08070D]/40 dark:to-transparent z-20"
      />

      {/* Floating Glass Header on mobile, classic docked header on PC */}
      <header className="absolute md:relative top-2.5 md:top-auto inset-x-3 md:inset-x-auto shrink-0 h-12 md:h-14 flex items-center justify-between gap-8 px-4 sm:px-6 rounded-2xl md:rounded-none ios-glass border md:border-0 md:border-b shadow-[0_8px_32px_rgba(36,18,82,0.09)] dark:shadow-[0_10px_36px_rgba(0,0,0,0.45)] md:shadow-none z-30">
        {/* Zone 1: Brand Title + Mobile Drawer Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          {activeTab === 'chat' && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                  setDesktopSidebarOpen((prev) => !prev);
                } else {
                  setMobileDrawerOpen(true);
                }
              }}
              aria-label="Toggle conversations sidebar"
              title="Toggle sidebar"
              className="min-h-[38px] min-w-[38px] -ml-1.5 flex items-center justify-center rounded-xl text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
            >
              <SidebarSlideIcon className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="text-lg font-display font-bold tracking-tight text-[#14111E] dark:text-[#F4F2FA] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
          >
            Vesper
          </button>
        </div>

        {/* Zone 2: Desktop Single-Line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#6D28D9] ${active
                  ? 'text-[#6D28D9] dark:text-[#C4B5FD]'
                  : 'text-[#5E5773] dark:text-[#A39CB9] hover:text-[#14111E] dark:hover:text-[#F4F2FA]'
                  }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[#6D28D9] dark:bg-[#A78BFA]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => handleNewThread()}
            className="inline-flex items-center gap-1.5 px-2.5 md:px-3.5 py-1.5 md:py-2 min-h-[32px] md:min-h-[38px] rounded-lg md:rounded-xl text-xs md:text-sm font-medium ios-plum-button text-white transition-all whitespace-nowrap shrink-0 active:scale-[0.97]"
          >
            <Plus className="w-3.5 h-3.5 md:w-4 md:h-4" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        onTouchStart={(e) => {
          if (activeTab !== 'chat' || mobileDrawerOpen) return;
          const t = e.touches[0];
          if (!t) return;
          if (t.clientX <= window.innerWidth * 0.6) {
            edgeSwipeStartRef.current = { x: t.clientX, y: t.clientY };
          } else {
            edgeSwipeStartRef.current = null;
          }
        }}
        onTouchMove={(e) => {
          const start = edgeSwipeStartRef.current;
          const t = e.touches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (dx > 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            edgeSwipeStartRef.current = null;
            setMobileDrawerOpen(true);
          } else if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx)) {
            edgeSwipeStartRef.current = null;
          }
        }}
        onTouchEnd={() => {
          edgeSwipeStartRef.current = null;
        }}
        onTouchCancel={() => {
          edgeSwipeStartRef.current = null;
        }}
        className="relative flex-1 min-h-0 flex overflow-hidden"
      >
        {activeTab === 'chat' && activeThread && (
          <>
            <Sidebar
              threads={threads}
              activeThreadId={activeThread.id}
              wraps={wraps}
              profile={profile}
              isSignedIn={Boolean(user)}
              guestQuota={guestQuota}
              onSelectThread={(id) => setActiveThreadId(id)}
              onNewThread={() => handleNewThread()}
              onTogglePin={handleTogglePinThread}
              onDeleteThread={handleDeleteThread}
              onOpenBilling={() => setActiveTab('billing')}
              onRequireSignIn={openSignInPrompt}
              onSignOut={handleSignOut}
              mobileOpen={mobileDrawerOpen}
              desktopOpen={desktopSidebarOpen}
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
            <div className="flex-1 min-w-0 h-full">
              <ChatView
                thread={activeThread}
                wraps={wraps}
                activeWrap={activeWrap}
                settings={settings}
                isStreaming={isStreaming}
                loadingMessages={loadingMessages}
                planId={activePlanId}
                messagesUsed={user ? messagesUsed : guestQuota.used}
                messageQuota={user ? messageQuota : guestQuota.limit}
                isSignedIn={Boolean(user)}
                getIdToken={getIdToken}
                onRequireSignIn={openSignInPrompt}
                onOpenBilling={() => setActiveTab('billing')}
                onSendMessage={handleSendMessage}
                onStopStreaming={handleStopStreaming}
                onRegenerateLast={handleRegenerateLast}
                onChangeWrap={handleChangeThreadWrap}
                onChangeMode={handleChangeThreadMode}
              />
            </div>
          </>
        )}

        {activeTab === 'wraps' && (
          <div className="flex-1 min-w-0 h-full">
            <WrapsView
              wraps={wraps}
              planId={activePlanId}
              onStartChatWithWrap={(wrapId) => handleNewThread(wrapId)}
              onCreateWrap={handleCreateWrap}
              onTogglePinWrap={handleTogglePinWrap}
              onDeleteWrap={handleDeleteWrap}
              onOpenBilling={() => setActiveTab('billing')}
            />
          </div>
        )}

        {activeTab === 'studio' && (
          <div className="flex-1 min-w-0 h-full">
            <StudioView
              wraps={wraps}
              onRunTemplateInChat={handleRunTemplateInChat}
            />
          </div>
        )}

        {activeTab === 'billing' && (
          <div className="flex-1 min-w-0 h-full">
            <BillingView
              profile={profile}
              invoices={invoices}
              customWrapCount={wraps.filter((w) => w.isCustom).length}
              loadingCloud={loadingCloud}
              isSignedIn={Boolean(user)}
              onRequireSignIn={openSignInPrompt}
              onConfirmPlanChange={handleConfirmPlanChange}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="flex-1 min-w-0 h-full">
            <SettingsView
              settings={settings}
              threads={threads}
              profile={profile}
              isSignedIn={Boolean(user)}
              onRequireSignIn={openSignInPrompt}
              onSignOut={handleSignOut}
              onOpenBilling={() => setActiveTab('billing')}
              onUpdateSettings={handleUpdateSettings}
              onResetWorkspace={handleResetWorkspace}
            />
          </div>
        )}
      </main>

      {/* Mobile Floating Frosted iOS Glass Dock (within 15% sticky height cap) */}
      <div className="md:hidden shrink-0 px-3 pt-1 pb-[calc(0.85rem+env(safe-area-inset-bottom,0px))] z-30">
        <nav
          aria-label="Mobile tab bar"
          className="grid grid-cols-5 items-center rounded-[24px] ios-glass border p-1 shadow-[0_10px_30px_rgba(36,18,82,0.12)] dark:shadow-[0_10px_34px_rgba(0,0,0,0.45)]"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[48px] py-1 rounded-[18px] transition-colors active:scale-[0.96] ${active
                  ? 'bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#DDD6FE]'
                  : 'text-[#5E5773] dark:text-[#A39CB9]'
                  }`}
              >
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight mt-0.5 whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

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
  );
}
