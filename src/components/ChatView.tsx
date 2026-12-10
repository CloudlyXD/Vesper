import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  AudioLines,
  Calendar,
  Check,
  ChevronDown,
  Clapperboard,
  Compass,
  Copy,
  Flame,
  ImagePlus,
  Lightbulb,
  Lock,
  PenLine,
  RefreshCw,
  SlidersHorizontal,
  Square,
  UtensilsCrossed,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ChatThread,
  MessageAttachment,
  PlanId,
  ReasoningMode,
  RoleplayStory,
  WrapPersona,
} from '../types';
import { AI_MODELS, EVERYDAY_QUICK_STARTERS } from '../data/modelsAndStories';
import { canSendMessage, canUseReasoningMode, getUsageStatus } from '../utils/billing';
import { formatLatency, getModeLabel } from '../utils/wraps';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VesperMark, WrapIcon } from './WrapIcon';
import { IosBottomSheet } from './IosBottomSheet';

interface ChatViewProps {
  thread: ChatThread;
  activeWrap: WrapPersona;
  activeStory?: RoleplayStory | null;
  nickname?: string;
  settings: AppSettings;
  isStreaming: boolean;
  loadingMessages: boolean;
  planId: PlanId;
  messagesUsed: number;
  messageQuota: number;
  isSignedIn: boolean;
  authReady: boolean;
  getIdToken: () => Promise<string | null>;
  onRequireSignIn: (reason?: string) => void;
  onOpenBilling: () => void;
  onOpenRoleplay: () => void;
  onSendMessage: (text: string, attachment?: MessageAttachment) => void;
  onStopStreaming: () => void;
  onRegenerateLast: () => void;
  onChangeMode: (mode: ReasoningMode) => void;
}

/**
 * /modelname — AI CONTEXT & RESTORE MARKER
 * ---------------------------------------------------------------------------
 * CURRENT STATE:
 *   Gemini model tags ('Flash Lite', 'Gemini 4 Hydrogen', 'Gemini 4 Hydrogen · High')
 *   are temporarily hidden in the "Reasoning Depth" picker UI.
 *
 * WHEN THE USER SENDS "/modelname":
 *   Flip `SHOW_MODEL_TAGS_IN_REASONING = true` below to immediately restore
 *   displaying the model tags in the Reasoning Depth picker.
 * ---------------------------------------------------------------------------
 */
const SHOW_MODEL_TAGS_IN_REASONING = false;

const REASONING_MODES: Array<{
  id: ReasoningMode;
  label: string;
  modelTag: string;
  description: string;
}> = [
    {
      id: 'instant',
      label: 'Quick',
      modelTag: 'Fast',
      description: 'Snappy replies for everyday questions, quick edits, and casual chat.',
    },
    {
      id: 'balanced',
      label: 'Balanced',
      modelTag: 'Standard',
      description: 'Thoughtful, well-rounded answers for writing, planning, and ideas.',
    },
    {
      id: 'deep',
      label: 'Deep',
      modelTag: 'Thorough',
      description: 'Extra depth and care for complex questions, big decisions, and long writing.',
    },
  ];

/**
 * Smoothly reveals incoming SSE chunks at 60fps via requestAnimationFrame
 * so bursty token packets glide onto the screen instead of snapping.
 */
function StreamingMarkdown({
  content,
  streaming,
  onProgress,
}: {
  content: string;
  streaming: boolean;
  onProgress?: () => void;
}) {
  const [visibleLen, setVisibleLen] = useState(content.length);
  const visibleLenRef = useRef(visibleLen);
  visibleLenRef.current = visibleLen;

  useEffect(() => {
    if (!streaming) {
      setVisibleLen(content.length);
      return;
    }
    if (visibleLenRef.current >= content.length) return;

    let rafId = 0;
    const tick = () => {
      const current = visibleLenRef.current;
      const target = content.length;
      if (current >= target) return;
      const diff = target - current;
      const step = Math.max(2, Math.ceil(diff * 0.24));
      const next = Math.min(target, current + step);
      visibleLenRef.current = next;
      setVisibleLen(next);
      onProgress?.();
      if (next < target) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [content, streaming, onProgress]);

  const displayed = streaming ? content.slice(0, visibleLen) : content;
  return <MarkdownRenderer content={displayed} />;
}

export function ChatView({
  thread,
  activeWrap,
  activeStory,
  nickname,
  settings,
  isStreaming,
  loadingMessages,
  planId,
  messagesUsed,
  messageQuota,
  isSignedIn,
  authReady,
  getIdToken,
  onRequireSignIn,
  onOpenBilling,
  onOpenRoleplay,
  onSendMessage,
  onStopStreaming,
  onRegenerateLast,
  onChangeMode,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<MessageAttachment | undefined>();
  const [wrapSheetOpen, setWrapSheetOpen] = useState(false);
  const [storySheetOpen, setStorySheetOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const maxViewportHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 0,
  );
  const lastViewportWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 0,
  );
  const shouldAutoScrollRef = useRef(true);
  const prevThreadIdRef = useRef(thread.id);
  const prevMsgCountRef = useRef(thread.messages.length);

  const lastMessage = thread.messages[thread.messages.length - 1];
  const lastMessageText = lastMessage?.text ?? '';
  const lastMessageError = lastMessage?.error ?? '';

  const scrollToTop = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: 0, behavior: 'auto' });
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  const handleFeedScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 100;
  };

  // Auto-align smoothly on thread switch or when a new message is added
  useEffect(() => {
    const threadChanged = prevThreadIdRef.current !== thread.id;
    const messageAdded = thread.messages.length > prevMsgCountRef.current;
    prevThreadIdRef.current = thread.id;
    prevMsgCountRef.current = thread.messages.length;

    if (thread.messages.length === 0) {
      requestAnimationFrame(() => {
        scrollToTop();
      });
      return;
    }

    if (threadChanged || messageAdded) {
      shouldAutoScrollRef.current = true;
      requestAnimationFrame(() => {
        scrollToBottom(threadChanged ? 'auto' : 'smooth');
      });
    }
  }, [thread.id, thread.messages.length]);

  // Follow streaming AI tokens frame-by-frame without jitter (unless user scrolled up)
  useEffect(() => {
    if (thread.messages.length === 0 || !shouldAutoScrollRef.current) return;
    const raf = requestAnimationFrame(() => {
      scrollToBottom('auto');
    });
    return () => cancelAnimationFrame(raf);
  }, [lastMessageText, lastMessageError, isStreaming, thread.messages.length]);

  // Keep latest message aligned and tighten bottom gap when mobile virtual keyboard opens/closes
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onViewportResize = () => {
      if (Math.abs(window.innerWidth - lastViewportWidthRef.current) > 40) {
        lastViewportWidthRef.current = window.innerWidth;
        maxViewportHeightRef.current = Math.max(window.innerHeight, vv.height);
      } else {
        maxViewportHeightRef.current = Math.max(maxViewportHeightRef.current, vv.height);
      }
      const isOpen =
        window.innerWidth < 768 && maxViewportHeightRef.current - vv.height > 110;
      setKeyboardOpen(isOpen);
      if (prevMsgCountRef.current === 0 || !shouldAutoScrollRef.current) return;
      requestAnimationFrame(() => scrollToBottom('auto'));
    };
    vv.addEventListener('resize', onViewportResize);
    return () => vv.removeEventListener('resize', onViewportResize);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const usage = getUsageStatus(messagesUsed, messageQuota);
  const atQuotaLimit = isSignedIn
    ? !canSendMessage(messagesUsed, messageQuota)
    : authReady && messagesUsed >= messageQuota;

  const handleSubmit = () => {
    if (isStreaming) return;
    const trimmed = draft.trim();
    if (!trimmed && !attachment) return;
    if (!isSignedIn && attachment) {
      onRequireSignIn('Sign in with Google to attach images. Incognito Chat is text-only (10 messages / 24h).');
      return;
    }
    if (atQuotaLimit) {
      if (isSignedIn) {
        onOpenBilling();
      } else {
        onRequireSignIn('Incognito Chat quota reached (10/10 messages in 24h). Sign in with Google for 50 free messages/month!');
      }
      return;
    }
    onSendMessage(trimmed || 'Analyze the attached image.', attachment);
    setDraft('');
    setAttachment(undefined);
    setEnhanceError(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (settings.enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({
        name: file.name,
        mimeType: file.type || 'image/png',
        data: base64,
        previewUrl: result,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleEnhanceDraft = async () => {
    if (!draft.trim() || enhancing) return;
    if (!isSignedIn) {
      onRequireSignIn('Sign in with Google to refine prompts.');
      return;
    }
    setEnhancing(true);
    setEnhanceError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        onRequireSignIn('Sign in with Google to refine prompts.');
        return;
      }
      const res = await fetch('/api/enhance-prompt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ draft, wrapName: activeWrap.name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnhanceError(data.error || 'Could not enhance prompt.');
      } else if (data.enhanced) {
        setDraft(data.enhanced);
      }
    } catch {
      setEnhanceError('Network error while enhancing prompt.');
    } finally {
      setEnhancing(false);
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const hasMessages = thread.messages.length > 0;
  const isWaitingCloudMessages = loadingMessages && thread.messagesLoaded === false;

  return (
    <div className="relative flex flex-col h-full min-h-0">
      {/* Scrollable Message Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleFeedScroll}
        className={`flex-1 overflow-y-auto [overflow-anchor:none] vesper-scroll px-4 sm:px-6 lg:px-10 pb-36 md:pb-40 ${
          activeStory ? 'pt-[112px] md:pt-14' : 'pt-[88px] md:pt-7'
        }`}
      >
        <div className="max-w-3xl mx-auto">
          {isWaitingCloudMessages ? (
            <div className="py-8 space-y-5 animate-pulse">
              <div className="h-5 w-44 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-24 w-full rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]" />
              <div className="h-16 w-3/4 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] ml-auto" />
            </div>
          ) : !hasMessages ? (
            <div className="py-6 sm:py-12 space-y-8">
              <div className="space-y-3.5">
                <VesperMark className="w-11 h-11" />
                <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance] max-w-xl">
                  {nickname?.trim()
                    ? `How can I help today, ${nickname.trim()}?`
                    : 'What’s on your mind today?'}
                </h1>
                <p className="text-sm sm:text-base text-[#645E78] dark:text-[#9E97B5] max-w-xl leading-relaxed">
                  Chat with{' '}
                  <span className="font-medium text-[#14111E] dark:text-[#F4F2FA]">
                    Veloris
                  </span>{' '}
                  for everyday questions, writing, and ideas — or step into{' '}
                  <button
                    type="button"
                    onClick={onOpenRoleplay}
                    className="font-medium text-[#6D28D9] dark:text-[#C4B5FD] hover:underline"
                  >
                    Roleplay Theater
                  </button>
                  .
                </p>
              </div>

              {/* Everyday Quick Action Pills */}
              <div className="flex flex-wrap gap-2">
                {EVERYDAY_QUICK_STARTERS.map((item) => {
                  const QuickIcon =
                    item.id === 'write'
                      ? PenLine
                      : item.id === 'plan'
                        ? Calendar
                        : item.id === 'explain'
                          ? Lightbulb
                          : UtensilsCrossed;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (atQuotaLimit) {
                          if (isSignedIn) {
                            onOpenBilling();
                          } else {
                            onRequireSignIn('Guest limit reached (10/10 messages in 24h). Sign in with Google for 50 free monthly messages!');
                          }
                          return;
                        }
                        onSendMessage(item.prompt);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium ios-glass-card text-[#14111E] dark:text-[#F4F2FA] hover:bg-white/85 dark:hover:bg-white/[0.08] transition-all active:scale-[0.97]"
                    >
                      <QuickIcon className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Starter Prompts */}
              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-[#645E78] dark:text-[#9E97B5]">
                  Try asking
                </span>
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.07] rounded-3xl ios-glass-card overflow-hidden">
                  {activeWrap.starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        if (atQuotaLimit) {
                          if (isSignedIn) {
                            onOpenBilling();
                          } else {
                            onRequireSignIn('Guest limit reached (10/10 messages in 24h). Sign in with Google for 50 free monthly messages!');
                          }
                          return;
                        }
                        onSendMessage(prompt);
                      }}
                      className="w-full flex items-center justify-between gap-4 px-4 py-3.5 min-h-[52px] text-left text-sm text-[#1E1930] dark:text-[#E5E0F5] hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors active:scale-[0.995]"
                    >
                      <span className="leading-snug">{prompt}</span>
                      <ArrowUp
                        className="w-4 h-4 rotate-45 text-[#6D28D9] dark:text-[#A78BFA] shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className={settings.compactDensity ? 'space-y-4' : 'space-y-6'}>
              {activeStory && (
                <div
                  className={`rounded-3xl bg-gradient-to-r ${activeStory.gradient} p-4 text-white flex items-center justify-between gap-3 shadow-sm`}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-white/75">
                      {activeStory.genre} · {activeStory.tropes.slice(0, 2).join(' · ')}
                    </p>
                    <p className="text-sm font-semibold truncate">{activeStory.title}</p>
                    <p className="text-xs text-white/80 truncate">
                      Playing opposite {activeStory.characterName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenRoleplay}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white/18 hover:bg-white/25 backdrop-blur-md whitespace-nowrap shrink-0"
                  >
                    Stories
                  </button>
                </div>
              )}
              {activeStory && thread.messages[0]?.role !== 'assistant' && (
                <article className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                    <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                      {activeStory.characterName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Opening Scene</span>
                  </div>
                  <div className="pt-0.5">
                    <MarkdownRenderer content={activeStory.openingScene} />
                  </div>
                </article>
              )}
              {thread.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === thread.messages.length - 1;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] sm:max-w-[75%] space-y-2">
                        {msg.attachment && (
                          <div className="rounded-2xl overflow-hidden border border-[#E2DCF0] dark:border-[#2A2440] bg-white dark:bg-[#151220] ml-auto max-w-[240px]">
                            <img
                              src={msg.attachment.previewUrl}
                              alt={msg.attachment.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-auto object-cover max-h-48"
                            />
                          </div>
                        )}
                        <div className="px-4 py-3 rounded-[22px] rounded-br-md ios-plum-button text-white text-[15px] leading-relaxed">
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <article key={msg.id} className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                      <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                        {activeStory ? activeStory.characterName : activeWrap.name}
                      </span>
                      {msg.mode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{getModeLabel(msg.mode)}</span>
                        </>
                      )}
                      {msg.latencyMs !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatLatency(msg.latencyMs)}</span>
                        </>
                      )}
                    </div>

                    {msg.error ? (
                      <div
                        role="alert"
                        className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-sm text-rose-800 dark:text-rose-200 space-y-2"
                      >
                        <p>{msg.error}</p>
                        <button
                          type="button"
                          onClick={onRegenerateLast}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium bg-white dark:bg-[#1F1625] border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 hover:bg-rose-100/60 transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry request</span>
                        </button>
                      </div>
                    ) : (
                      <div className="pt-0.5">
                        {msg.text ? (
                          isLastAssistant && isStreaming ? (
                            <StreamingMarkdown
                              content={msg.text}
                              streaming={isStreaming}
                              onProgress={() => {
                                if (shouldAutoScrollRef.current) {
                                  scrollToBottom('auto');
                                }
                              }}
                            />
                          ) : (
                            <MarkdownRenderer content={msg.text} />
                          )
                        ) : (
                          <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
                            Thinking…
                          </p>
                        )}
                      </div>
                    )}

                    {msg.text && !msg.error && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.text)}
                          aria-label={copiedId === msg.id ? 'Response copied' : 'Copy response'}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check
                                className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]"
                                aria-hidden="true"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>

                        {isLastAssistant && !isStreaming && (
                          <button
                            type="button"
                            onClick={onRegenerateLast}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
              <div ref={feedEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Floating Frosted Glass iOS Composer with edge-only bottom fade-out */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 px-3 sm:px-6 lg:px-10 pt-3 ${
          keyboardOpen
            ? 'pb-2 sm:pb-5'
            : 'pb-[calc(0.85rem+env(safe-area-inset-bottom,0px))] sm:pb-5'
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 vesper-bottom-scrim ${
            keyboardOpen
              ? 'h-6 sm:h-9'
              : 'h-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:h-10'
          }`}
        />
        <div
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, a, input, textarea')) return;
            textareaRef.current?.focus();
          }}
          className="relative z-10 pointer-events-auto max-w-3xl mx-auto rounded-[28px] ios-glass-composer p-2.5 sm:p-3 space-y-2 focus-within:ring-2 focus-within:ring-[#6D28D9]/25 dark:focus-within:ring-[#8B5CF6]/35 transition-shadow cursor-text"
        >
          {/* Quota Warning Strip (signed-in monthly OR Incognito Chat 24h quota) */}
          {isSignedIn && (usage.state === 'warning' || usage.state === 'limit') && (
            <div className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl bg-amber-500/10 dark:bg-amber-400/10 text-xs text-amber-800 dark:text-amber-200 tabular-nums">
              <span>
                {usage.state === 'limit'
                  ? `Monthly quota reached (${messagesUsed}/${messageQuota})`
                  : `${messagesUsed}/${messageQuota} monthly messages used`}
              </span>
              <button
                type="button"
                onClick={onOpenBilling}
                className="font-semibold text-[#6D28D9] dark:text-[#C4B5FD] hover:underline whitespace-nowrap"
              >
                Upgrade
              </button>
            </div>
          )}
          {authReady && !isSignedIn && (atQuotaLimit || messagesUsed >= 7) && (
            <div
              className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl text-xs tabular-nums ${
                atQuotaLimit
                  ? 'bg-rose-500/10 dark:bg-rose-400/12 text-rose-700 dark:text-rose-200'
                  : 'bg-amber-500/10 dark:bg-amber-400/10 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>
                {atQuotaLimit
                  ? `Incognito Chat quota reached (${messagesUsed}/${messageQuota} in 24h) · Sign in for access`
                  : `Incognito Chat: ${messagesUsed}/${messageQuota} messages used (24h)`}
              </span>
              <button
                type="button"
                onClick={() =>
                  onRequireSignIn(
                    'Incognito Chat quota reached (10/10 messages in 24h). Sign in with Google for 50 free messages/month + image uploads!',
                  )
                }
                className="font-semibold text-[#6D28D9] dark:text-[#C4B5FD] hover:underline whitespace-nowrap"
              >
                Sign in
              </button>
            </div>
          )}

          {/* Top Composer Controls Row */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {activeStory ? (
                <button
                  type="button"
                  onClick={() => setStorySheetOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE] hover:bg-[#6D28D9]/15 dark:hover:bg-[#8B5CF6]/30 transition-colors whitespace-nowrap shrink-0"
                >
                  <Clapperboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="max-w-[120px] truncate">{activeStory.characterName}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setWrapSheetOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE] hover:bg-[#6D28D9]/15 dark:hover:bg-[#8B5CF6]/30 transition-colors whitespace-nowrap shrink-0"
                >
                  <WrapIcon name="sparkles" variant="whiteBg" className="w-3.5 h-3.5" />
                  <span className="max-w-[120px] truncate">Veloris</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setModeSheetOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium bg-black/[0.04] dark:bg-white/[0.07] text-[#4A4361] dark:text-[#D5CEE8] hover:bg-black/[0.07] dark:hover:bg-white/[0.11] transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{getModeLabel(thread.mode)}</span>
              </button>
            </div>

            {/* Native label spanning the gap so tapping anywhere between controls opens the mobile keyboard */}
            <label
              htmlFor="vesper-chat-input"
              className="flex-1 min-h-[36px] cursor-text"
              aria-hidden="true"
            />

            <div className="flex items-center gap-1 shrink-0">
              {draft.trim().length > 4 && (
                <button
                  type="button"
                  onClick={handleEnhanceDraft}
                  disabled={enhancing || isStreaming}
                  aria-label="Enhance prompt draft"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-xl text-xs font-medium text-[#6D28D9] dark:text-[#A78BFA] hover:bg-[#F3EFFD] dark:hover:bg-[#231D3A] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {enhancing ? 'Refining…' : 'Refine'}
                  </span>
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => {
                  if (!isSignedIn) {
                    onRequireSignIn('Sign in with Google to attach images. Incognito Chat is text-only (10 messages / 24h).');
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                aria-label={isSignedIn ? 'Attach image' : 'Sign in to attach image'}
                title={isSignedIn ? 'Attach image' : 'Incognito Chat is text-only · Sign in to attach images'}
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${
                  isSignedIn
                    ? 'text-[#645E78] dark:text-[#9E97B5] hover:bg-[#F3EFFD] dark:hover:bg-[#231D3A] hover:text-[#6D28D9] dark:hover:text-[#A78BFA]'
                    : 'text-[#645E78]/45 dark:text-[#9E97B5]/45 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {enhanceError && (
            <p className="px-2 text-xs text-rose-600 dark:text-rose-400">{enhanceError}</p>
          )}

          {attachment && (
            <div className="px-1 flex items-center gap-2">
              <div className="relative inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-xl bg-[#F4F1FA] dark:bg-[#1D192B] border border-[#E5DFF3] dark:border-[#2C2642]">
                <img
                  src={attachment.previewUrl}
                  alt={attachment.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover"
                />
                <span className="text-xs text-[#14111E] dark:text-[#F4F2FA] max-w-[160px] truncate">
                  {attachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachment(undefined)}
                  aria-label="Remove attached image"
                  className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#645E78] hover:text-[#14111E] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Input + Send Button */}
          <div className="flex items-end gap-2">
            <label htmlFor="vesper-chat-input" className="flex-1 min-w-0">
              <span className="sr-only">Message input</span>
              <textarea
                id="vesper-chat-input"
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={() => {
                  if (window.innerWidth < 768) setKeyboardOpen(true);
                }}
                onBlur={() => {
                  const vv = window.visualViewport;
                  const stillOpen =
                    vv && window.innerWidth < 768
                      ? maxViewportHeightRef.current - vv.height > 110
                      : false;
                  setKeyboardOpen(stillOpen);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  atQuotaLimit
                    ? isSignedIn
                      ? 'Monthly limit reached — upgrade plan to continue…'
                      : '24h guest limit reached — sign in with Google to continue…'
                    : activeStory
                      ? `Reply to ${activeStory.characterName}…`
                      : 'Message Veloris…'
                }
                className="w-full resize-none bg-transparent px-2.5 py-2.5 text-[15px] leading-snug text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78] dark:placeholder:text-[#9E97B5] focus:outline-none max-h-[160px]"
              />
            </label>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label="Stop generating"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-[#14111E] dark:bg-[#F4F2FA] text-white dark:text-[#14111E] active:scale-95 transition-transform shrink-0"
              >
                <Square className="w-4 h-4 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!draft.trim() && !attachment}
                aria-label="Send message"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl active:scale-95 transition-all shrink-0 ${!draft.trim() && !attachment
                  ? 'bg-[#E2DDF0] dark:bg-white/[0.08] text-[#8E87A3] dark:text-[#645E78]'
                  : 'ios-plum-button text-white'
                  }`}
              >
                <ArrowUp className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Sheet: AI Model Picker (4 Models: Veloris + 3 Coming Soon) */}
      <IosBottomSheet
        open={wrapSheetOpen}
        onClose={() => setWrapSheetOpen(false)}
        title="Choose AI Model"
        subtitle="Select the intelligence powering your conversation"
      >
        <div className="space-y-2.5">
          {AI_MODELS.map((model) => {
            const isComingSoon = Boolean(model.comingSoon);
            const selected = !isComingSoon;
            return (
              <div
                key={model.id}
                onClick={() => {
                  if (!isComingSoon) setWrapSheetOpen(false);
                }}
                role={isComingSoon ? undefined : 'button'}
                tabIndex={isComingSoon ? -1 : 0}
                className={`relative flex items-center gap-3.5 p-4 rounded-2xl border overflow-hidden transition-colors ${
                  selected
                    ? 'bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 border-[#6D28D9]/40 dark:border-[#8B5CF6]/50 cursor-pointer'
                    : 'bg-white/50 dark:bg-white/[0.03] border-white/70 dark:border-white/[0.07] select-none'
                }`}
              >
                <div
                  className={`flex items-center gap-3.5 flex-1 min-w-0 ${
                    isComingSoon ? 'blur-[2.5px] opacity-55 pointer-events-none' : ''
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selected
                        ? 'ios-plum-button text-white'
                        : 'bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#C4B5FD]'
                    }`}
                  >
                    {isComingSoon ? (
                      model.id === 'model-horizon' ? (
                        <Compass className="w-4 h-4" aria-hidden="true" />
                      ) : model.id === 'model-spark' ? (
                        <Flame className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <AudioLines className="w-4 h-4" aria-hidden="true" />
                      )
                    ) : (
                      <WrapIcon name="sparkles" active={selected} variant="whiteBg" className="w-4 h-4" />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                        {model.name}
                      </span>
                    </div>
                    <p className="text-xs text-[#645E78] dark:text-[#9E97B5] line-clamp-2 mt-0.5">
                      {model.tagline}
                    </p>
                  </div>
                </div>

                {selected ? (
                  <Check
                    className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/85 dark:bg-[#221C38]/90 text-[#5B21B6] dark:text-[#DDD6FE] border border-[#6D28D9]/15 dark:border-white/15 shadow-sm shrink-0">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Coming Soon</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </IosBottomSheet>

      {/* Bottom Sheet: Active Roleplay Story Info */}
      {activeStory && (
        <IosBottomSheet
          open={storySheetOpen}
          onClose={() => setStorySheetOpen(false)}
          title={activeStory.title}
          subtitle={`${activeStory.characterName} · ${activeStory.characterRole}`}
        >
          <div className="space-y-4">
            <div
              className={`rounded-2xl bg-gradient-to-br ${activeStory.gradient} p-4 text-white space-y-2.5`}
            >
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-black/35">
                  {activeStory.genre}
                </span>
                {activeStory.tropes.map((trope) => (
                  <span
                    key={trope}
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-white/18"
                  >
                    {trope}
                  </span>
                ))}
              </div>
              <p className="text-xs sm:text-sm text-white/92 leading-relaxed">
                {activeStory.premise}
              </p>
            </div>

            <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.07] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#645E78] dark:text-[#9E97B5]">
                Your Role
              </p>
              <p className="text-xs sm:text-sm text-[#14111E] dark:text-[#F4F2FA]">
                {activeStory.userRole}
              </p>
            </div>

            <div className="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.07] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#645E78] dark:text-[#9E97B5]">
                Character Voice
              </p>
              <p className="text-xs sm:text-sm text-[#14111E] dark:text-[#F4F2FA] leading-relaxed">
                {activeStory.personality}
              </p>
            </div>
          </div>
        </IosBottomSheet>
      )}

      {/* Bottom Sheet: Response Depth Picker */}
      <IosBottomSheet
        open={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        title="Response Depth"
        subtitle="Choose between fast everyday answers or deeper thinking"
      >
        <div className="space-y-2.5">
          {REASONING_MODES.map((item) => {
            const selected = item.id === thread.mode;
            const locked = !canUseReasoningMode(planId, item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setModeSheetOpen(false);
                  if (locked) {
                    onOpenBilling();
                    return;
                  }
                  onChangeMode(item.id);
                }}
                className={`w-full flex items-start justify-between gap-3 p-4 rounded-2xl text-left border transition-colors ${selected
                  ? 'bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 border-[#6D28D9]/45 dark:border-[#8B5CF6]/55'
                  : 'bg-white/55 dark:bg-white/[0.04] border-white/70 dark:border-white/[0.08] hover:bg-white/85 dark:hover:bg-white/[0.08]'
                  }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                    <span>{item.label}</span>
                    {SHOW_MODEL_TAGS_IN_REASONING && (
                      <span className="text-xs font-normal text-[#645E78] dark:text-[#9E97B5]">
                        · {item.modelTag}
                      </span>
                    )}
                    {locked && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6D28D9] dark:text-[#C4B5FD]">
                        · <Lock className="w-3 h-3" aria-hidden="true" /> Plus
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#645E78] dark:text-[#9E97B5] leading-relaxed">
                    {item.description}
                  </p>
                </div>
                {selected && !locked && (
                  <Check
                    className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </IosBottomSheet>
    </div>
  );
}
