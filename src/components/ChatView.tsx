import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  VESPER_BOUNCE_SPRING,
  VESPER_EASE,
  VESPER_SPRING,
  fadeSlideItem,
  staggerContainer,
} from '../utils/motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Compass,
  Copy,
  FileText,
  Globe,
  Swords,
  Flame,
  FolderOpen,
  Image as ImageIcon,
  Lightbulb,
  Lock,
  Mic,
  Paperclip,
  PenLine,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  ThumbsDown,
  ThumbsUp,
  Type,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  BirthdayReward,
  ChatThread,
  EffortLevel,
  MessageAttachment,
  PlanId,
  ReasoningMode,
  RoleplayStory,
  WrapPersona,
} from '../types';
import { AI_MODELS, EVERYDAY_QUICK_STARTERS } from '../data/modelsAndStories';
import { canSendMessage, canUseReasoningMode, getUsageStatus } from '../utils/billing';
import { formatLatency, getModeLabel } from '../utils/wraps';
import { getAllWelcomePreviews, getDynamicWelcomeForSession, isTodayBirthday } from '../utils/welcome';
import { BirthdayGiftBox } from './BirthdayGiftBox';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VesperMark, WrapIcon } from './WrapIcon';
import { IosBottomSheet } from './IosBottomSheet';
import { ThinkingBlock } from './ThinkingBlock';
import { SearchProgressBlock } from './SearchProgressBlock';
import { DebateBlock } from './DebateBlock';
import { VoiceDictationBar } from './VoiceDictationBar';

interface ChatViewProps {
  thread: ChatThread;
  activeWrap: WrapPersona;
  activeStory?: RoleplayStory | null;
  nickname?: string;
  birthday?: string;
  birthdayReward?: BirthdayReward | null;
  deepPassesRemaining?: number;
  onClaimBirthdayReward?: (reward: BirthdayReward) => void;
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
  onResetRoleplay?: () => void;
  onSendMessage: (
    text: string,
    attachment?: MessageAttachment,
    debate?: boolean,
    webSearch?: boolean,
  ) => void;
  onRedoDebate?: (messageId: string) => void;
  onStopStreaming: () => void;
  onRegenerateLast: () => void;
  onEditMessage?: (messageId: string, newText: string, debate?: boolean) => void;
  onSwitchBranch?: (messageId: string, targetIndex: number) => void;
  onChangeMode: (mode: ReasoningMode) => void;
  onChangeEffort?: (effort: EffortLevel, mode: ReasoningMode) => void;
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
const SHOW_RESPONSE_META_DETAILS = false;
const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  extra: 'Extra',
  max: 'Max',
};

const MINIMAL_NEW_CHAT_HERO = true;
let hasPlayedPrismIntro = false;

let cachedSessionWelcome: string | null = null;

export function resetPrismIntro() {
  hasPlayedPrismIntro = false;
}

const HERO_FONT_OPTIONS = [
  { id: 'instrument', label: 'Instrument Serif', family: "'Instrument Serif', Georgia, serif" },
  { id: 'newsreader', label: 'Newsreader', family: "'Newsreader', Georgia, serif" },
  { id: 'cormorant', label: 'Cormorant', family: "'Cormorant Garamond', Georgia, serif" },
  { id: 'fraunces', label: 'Fraunces', family: "'Fraunces', Georgia, serif" },
  { id: 'playfair', label: 'Playfair Display', family: "'Playfair Display', Georgia, serif" },
  { id: 'lora', label: 'Lora', family: "'Lora', Georgia, serif" },
  { id: 'dmserif', label: 'DM Serif', family: "'DM Serif Display', Georgia, serif" },
  { id: 'bricolage', label: 'Bricolage', family: "'Bricolage Grotesque', sans-serif" },
] as const;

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
  const onProgressRef = useRef(onProgress);
  visibleLenRef.current = visibleLen;
  onProgressRef.current = onProgress;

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
      onProgressRef.current?.();
      if (next < target) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [content, streaming]);

  const displayed = streaming ? content.slice(0, visibleLen) : content;
  return <MarkdownRenderer content={displayed} streaming={streaming} />;
}

const EXPERIMENTAL_PILL_AURORA_BG = true;

export function ChatView({
  thread,
  activeWrap,
  activeStory,
  nickname,
  birthday,
  birthdayReward,
  deepPassesRemaining = 0,
  onClaimBirthdayReward,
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
  onResetRoleplay,
  onSendMessage,
  onRedoDebate,
  onStopStreaming,
  onRegenerateLast,
  onEditMessage,
  onSwitchBranch,
  onChangeMode,
  onChangeEffort,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<MessageAttachment | undefined>();
  const [wrapSheetOpen, setWrapSheetOpen] = useState(false);
  const [storySheetOpen, setStorySheetOpen] = useState(false);
  const [showPrismIntro, setShowPrismIntro] = useState(() => !hasPlayedPrismIntro);
  const [heroFontId, setHeroFontId] = useState<(typeof HERO_FONT_OPTIONS)[number]['id']>('instrument');
  const [debateEnabled, setDebateEnabled] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [editingMsg, setEditingMsg] = useState<{ id: string; originalText: string } | null>(null);
  const savedDraftBeforeEditRef = useRef('');

  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);

  useEffect(() => {
    if (!attachMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        attachMenuRef.current &&
        !attachMenuRef.current.contains(target) &&
        !(target instanceof Element && target.closest('[data-attach-menu-trigger="true"]'))
      ) {
        setAttachMenuOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setAttachMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen]);

  useEffect(() => {
    if (!showPrismIntro) return;
    const timer = window.setTimeout(() => {
      hasPlayedPrismIntro = true;
      setShowPrismIntro(false);
    }, 2850);
    return () => window.clearTimeout(timer);
  }, [showPrismIntro]);
  const [heroPreviewIdx, setHeroPreviewIdx] = useState<number | null>(null);
  const [modelSheetPage, setModelSheetPage] = useState<'main' | 'depth'>('main');
  const [effortLevel, setEffortLevel] = useState<EffortLevel>(() => {
    if (settings.effortLevel) return settings.effortLevel;
    return thread.mode === 'instant' ? 'low' : thread.mode === 'deep' ? 'high' : 'medium';
  });
  useEffect(() => {
    if (settings.effortLevel) {
      setEffortLevel(settings.effortLevel);
      return;
    }
    setEffortLevel((prev) => {
      if (thread.mode === 'instant') return 'low';
      if (thread.mode === 'balanced') return 'medium';
      return prev === 'high' || prev === 'extra' || prev === 'max' ? prev : 'high';
    });
  }, [settings.effortLevel, thread.id, thread.mode]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [enhancing, setEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const isMobileKeyboardFocused =
    composerFocused && typeof window !== 'undefined' && window.innerWidth < 768 && keyboardOpen;
  const showModePill = !activeStory && (isMobileKeyboardFocused || draft.trim().length > 0);

  useEffect(() => {
    if (!showModePill && (webSearchEnabled || debateEnabled)) {
      setWebSearchEnabled(false);
      setDebateEnabled(false);
    }
  }, [showModePill, webSearchEnabled, debateEnabled]);
  const [feedbackByMsgId, setFeedbackByMsgId] = useState<Record<string, 'like' | 'dislike'>>({});
  const [feedbackSheet, setFeedbackSheet] = useState<{
    messageId: string;
    rating: 'like' | 'dislike';
  } | null>(null);
  const [feedbackIssue, setFeedbackIssue] = useState<string>('Other');
  const [feedbackDetails, setFeedbackDetails] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [userMsgMenu, setUserMsgMenu] = useState<{
    id: string;
    text: string;
    createdAt: number;
    anchorTop: number;
    anchorBottom: number;
    anchorRight: number;
  } | null>(null);
  const [selectTextContent, setSelectTextContent] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerWrapperRef = useRef<HTMLDivElement | null>(null);
  const editScrollTimerRef = useRef<number | null>(null);
  const maxViewportHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 0,
  );
  const lastViewportWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : 0,
  );
  const shouldAutoScrollRef = useRef(true);
  const feedContentRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [suppressScrollDownAfterEdit, setSuppressScrollDownAfterEdit] = useState(false);
  const prevThreadIdRef = useRef(thread.id);
  const prevMsgCountRef = useRef(thread.messages.length);

  const lastMessage = thread.messages[thread.messages.length - 1];
  const lastMessageText = lastMessage?.text ?? '';
  const lastMessageError = lastMessage?.error ?? '';

  const scrollToTop = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = 0;
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (behavior === 'auto') {
      el.scrollTop = el.scrollHeight;
    } else {
      el.scrollTo({ top: el.scrollHeight, behavior });
    }
  };

  const handleFeedScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 36) {
      shouldAutoScrollRef.current = true;
    }
    setShowScrollDown(thread.messages.length > 0 && distanceFromBottom > 140);
  };

  const handleScrollToBottomClick = () => {
    shouldAutoScrollRef.current = true;
    setShowScrollDown(false);
    scrollToBottom('smooth');
  };

  // Follow DOM height growth during live streaming (bulletproof across every message)
  useEffect(() => {
    const contentEl = feedContentRef.current;
    if (!contentEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (shouldAutoScrollRef.current && prevMsgCountRef.current > 0) {
        scrollToBottom('auto');
      }
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, []);

  // Auto-align smoothly on thread switch or when a new message is added
  useEffect(() => {
    const threadChanged = prevThreadIdRef.current !== thread.id;
    const messageAdded = thread.messages.length > prevMsgCountRef.current;
    prevThreadIdRef.current = thread.id;
    prevMsgCountRef.current = thread.messages.length;

    if (thread.messages.length === 0) {
      setShowScrollDown(false);
      requestAnimationFrame(() => {
        scrollToTop();
      });
      return;
    }

    if (threadChanged || messageAdded) {
      shouldAutoScrollRef.current = true;
      setShowScrollDown(false);
      requestAnimationFrame(() => {
        scrollToBottom(threadChanged ? 'auto' : 'smooth');
      });
    }
  }, [thread.id, thread.messages.length]);

  // Follow streaming AI tokens immediately (never cancel rAF mid-stream) unless user scrolled up
  useEffect(() => {
    if (thread.messages.length === 0 || !shouldAutoScrollRef.current) return;
    scrollToBottom('auto');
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
      if (window.innerWidth < 768) {
        const isOpen = maxViewportHeightRef.current - vv.height > 110;
        setKeyboardOpen(isOpen);
        if (!isOpen && document.activeElement === textareaRef.current) {
          textareaRef.current?.blur();
          setComposerFocused(false);
        }
      }
      if (prevMsgCountRef.current === 0 || !shouldAutoScrollRef.current) return;
      requestAnimationFrame(() => scrollToBottom('auto'));
    };
    vv.addEventListener('resize', onViewportResize);
    return () => vv.removeEventListener('resize', onViewportResize);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const prevHeight = el.style.height || `${el.offsetHeight}px`;
    el.style.transition = 'none';
    el.style.height = 'auto';
    const nextHeight = `${Math.min(el.scrollHeight, 160)}px`;
    if (prevHeight !== nextHeight) {
      el.style.height = prevHeight;
      void el.offsetHeight;
      el.style.transition = '';
      el.style.height = nextHeight;
    } else {
      el.style.height = nextHeight;
      el.style.transition = '';
    }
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
    if (editingMsg) {
      if (trimmed && trimmed !== editingMsg.originalText.trim()) {
        onEditMessage?.(editingMsg.id, trimmed, debateEnabled);
      }
      setEditingMsg(null);
      savedDraftBeforeEditRef.current = '';
      setDraft('');
      setEnhanceError(null);
      return;
    }
    onSendMessage(
      trimmed || 'Analyze the attached image.',
      attachment,
      debateEnabled,
      webSearchEnabled,
    );
    setDraft('');
    setAttachment(undefined);
    setEnhanceError(null);
  };

  const isMobileTouchDevice = () =>
    typeof window !== 'undefined' &&
    (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches);

  const scrollMessageIntoEditView = (id: string) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const msgEl = container.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
    if (!msgEl) return;

    const containerRect = container.getBoundingClientRect();
    const msgRect = msgEl.getBoundingClientRect();
    const composerRect = composerWrapperRef.current?.getBoundingClientRect();
    // Leave room for the composer + floating editing bar (~52px) + 14px breathing room
    const visibleBottom = composerRect ? composerRect.top - 54 : containerRect.bottom - 160;
    const visibleTop = containerRect.top + 88;

    if (msgRect.bottom > visibleBottom) {
      const delta = msgRect.bottom - visibleBottom;
      container.scrollTo({
        top: Math.max(0, container.scrollTop + delta),
        behavior: 'smooth',
      });
    } else if (msgRect.top < visibleTop) {
      const delta = msgRect.top - visibleTop;
      container.scrollTo({
        top: Math.max(0, container.scrollTop + delta),
        behavior: 'smooth',
      });
    }
  };

  const startEditingMessage = (id: string, text: string) => {
    if (isStreaming) return;
    if (!editingMsg) {
      savedDraftBeforeEditRef.current = draft;
    }
    shouldAutoScrollRef.current = false;
    setEditingMsg({ id, originalText: text });
    setDraft(text);
    const el = textareaRef.current;
    if (el) {
      // Pre-sync value and height before focus() so mobile keyboard positioning sees the final box size immediately
      el.value = text;
      el.style.transition = 'none';
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
      void el.offsetHeight;
      el.style.transition = '';
      el.focus({ preventScroll: true });
      window.requestAnimationFrame(() => {
        el.setSelectionRange(text.length, text.length);
        scrollMessageIntoEditView(id);
      });
      if (editScrollTimerRef.current) {
        window.clearTimeout(editScrollTimerRef.current);
      }
      editScrollTimerRef.current = window.setTimeout(() => {
        editScrollTimerRef.current = null;
        scrollMessageIntoEditView(id);
      }, 220);
    }
  };

  const cancelEditingMessage = () => {
    if (editScrollTimerRef.current) {
      window.clearTimeout(editScrollTimerRef.current);
      editScrollTimerRef.current = null;
    }
    setSuppressScrollDownAfterEdit(true);
    setEditingMsg(null);
    setDraft(savedDraftBeforeEditRef.current);
    savedDraftBeforeEditRef.current = '';
    if (isMobileTouchDevice()) {
      // Let editing-prompt-bar & textarea collapse animate smoothly in place before dismissing the keyboard
      window.setTimeout(() => {
        textareaRef.current?.blur();
        setKeyboardOpen(false);
      }, 170);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && editingMsg) {
      e.preventDefault();
      cancelEditingMessage();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      // Mobile keyboards use Enter for line breaks; PC Enter sends when enabled
      if (isMobileTouchDevice() || !settings.enterToSend) return;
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

  const DISLIKE_ISSUE_OPTIONS = [
    'Other',
    'UI bug',
    'Harmful content',
    'Overactive refusal',
    "Didn't follow my request",
    'Not factually correct',
    'Incomplete response',
    'Issue with memory',
  ] as const;

  const openFeedbackSheet = (messageId: string, rating: 'like' | 'dislike') => {
    setFeedbackIssue('Other');
    setFeedbackDetails('');
    setFeedbackSheet({ messageId, rating });
  };

  const handleSubmitFeedback = async () => {
    if (!feedbackSheet || feedbackSubmitting) return;
    const { messageId, rating } = feedbackSheet;
    setFeedbackSubmitting(true);
    setFeedbackByMsgId((prev) => ({ ...prev, [messageId]: rating }));
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          threadId: thread.id,
          messageId,
          rating,
          issueType: rating === 'dislike' ? feedbackIssue : undefined,
          details: feedbackDetails.trim() || undefined,
        }),
      });
    } catch {
      // Non-blocking feedback log
    } finally {
      setFeedbackSubmitting(false);
      setFeedbackSheet(null);
      setFeedbackDetails('');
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
  const isBirthdayToday = isTodayBirthday(birthday);
  const dynamicWelcome = useMemo(() => {
    if (isBirthdayToday) return getDynamicWelcomeForSession(nickname, birthday);
    if (!cachedSessionWelcome) {
      cachedSessionWelcome = getDynamicWelcomeForSession(nickname, birthday);
    }
    return cachedSessionWelcome;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBirthdayToday]);
  const welcomePreviews = useMemo(() => getAllWelcomePreviews(nickname), [nickname]);
  const displayedWelcome =
    heroPreviewIdx !== null && welcomePreviews.length > 0
      ? welcomePreviews[((heroPreviewIdx % welcomePreviews.length) + welcomePreviews.length) % welcomePreviews.length]
      : dynamicWelcome;

  return (
    <div className="relative flex flex-col h-full min-h-0">
      {/* Scrollable Message Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleFeedScroll}
        onWheel={(e) => {
          if (suppressScrollDownAfterEdit) setSuppressScrollDownAfterEdit(false);
          if (e.deltaY < 0) {
            shouldAutoScrollRef.current = false;
          }
        }}
        onTouchStart={(e) => {
          touchStartYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          if (suppressScrollDownAfterEdit) setSuppressScrollDownAfterEdit(false);
          const y = e.touches[0]?.clientY;
          if (y != null && touchStartYRef.current != null && y - touchStartYRef.current > 8) {
            shouldAutoScrollRef.current = false;
          }
        }}
        onPointerDown={(e) => {
          // Clicking/dragging the scrollbar track itself should pause auto-follow
          if (e.target === e.currentTarget) {
            if (suppressScrollDownAfterEdit) setSuppressScrollDownAfterEdit(false);
            shouldAutoScrollRef.current = false;
          }
        }}
        onMouseDown={(e) => {
          // Keep mobile keyboard open when tapping empty chat space (closes only on Back / dismiss)
          if (
            isMobileTouchDevice() &&
            document.activeElement === textareaRef.current &&
            !(e.target as HTMLElement).closest('button, a, input, textarea, select')
          ) {
            e.preventDefault();
          }
        }}
        className={`flex-1 overflow-y-auto [scrollbar-gutter:stable] ${isStreaming ? '[overflow-anchor:none]' : ''} vesper-scroll px-4 sm:px-6 lg:px-10 pb-36 md:pb-40 ${activeStory ? 'pt-[68px] md:pt-[72px]' : 'pt-[88px] md:pt-20'
          }`}
      >
        <div ref={feedContentRef} className="max-w-3xl mx-auto">
          {isWaitingCloudMessages ? (
            <div className="py-8 space-y-5 animate-pulse">
              <div className="h-5 w-44 rounded-lg bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-24 w-full rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]" />
              <div className="h-16 w-3/4 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] ml-auto" />
            </div>
          ) : !hasMessages ? (
            MINIMAL_NEW_CHAT_HERO ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, ease: VESPER_EASE }}
                className="relative min-h-[52lvh] flex flex-col items-center justify-center text-center px-4 gap-5"
              >
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() =>
                    setHeroPreviewIdx((prev) =>
                      prev === null ? welcomePreviews.length - 1 : prev - 1,
                    )
                  }
                  aria-label="Previous welcome message"
                  className="lg:hidden absolute left-2 bottom-2 w-9 h-9 rounded-full ios-glass border border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_4px_14px_rgba(24,12,60,0.06)] dark:![box-shadow:0_4px_16px_rgba(0,0,0,0.34)] flex items-center justify-center text-[#14111E] dark:text-[#F4F2FA]"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </motion.button>

                <h1
                  style={{
                    fontFamily:
                      typeof window !== 'undefined' && window.innerWidth >= 1024
                        ? "'Bricolage Grotesque', sans-serif"
                        : HERO_FONT_OPTIONS.find((f) => f.id === heroFontId)?.family ??
                        "'Bricolage Grotesque', sans-serif",
                  }}
                  className="text-4xl sm:text-[52px] font-normal tracking-[-0.015em] leading-[1.12] text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance] max-w-2xl transition-all duration-200 lg:-translate-y-[10vh]"
                >
                  {displayedWelcome}
                </h1>

                {isBirthdayToday && onClaimBirthdayReward && (
                  <BirthdayGiftBox
                    nickname={nickname}
                    reward={birthdayReward}
                    onClaimReward={onClaimBirthdayReward}
                  />
                )}

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.92 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() =>
                    setHeroPreviewIdx((prev) => (prev === null ? 0 : prev + 1))
                  }
                  aria-label="Next welcome message"
                  className="lg:hidden absolute right-2 bottom-2 w-9 h-9 rounded-full ios-glass border border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_4px_14px_rgba(24,12,60,0.06)] dark:![box-shadow:0_4px_16px_rgba(0,0,0,0.34)] flex items-center justify-center text-[#14111E] dark:text-[#F4F2FA]"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </motion.button>
                <div className="lg:hidden space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#645E78] dark:text-[#9E97B5]">
                    Experimental
                  </p>
                  <p className="text-[11px] text-[#645E78]/85 dark:text-[#9E97B5]/85">
                    Use <code className="font-mono text-[#6D28D9] dark:text-[#C4B5FD]">/fontdone &lt;Font Name&gt;</code> &amp;{' '}
                    <code className="font-mono text-[#6D28D9] dark:text-[#C4B5FD]">/removebutton</code> to finalize
                  </p>
                </div>
                <div className="lg:hidden flex flex-wrap items-center justify-center gap-1.5">
                  {HERO_FONT_OPTIONS.map((font) => {
                    const active = heroFontId === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => setHeroFontId(font.id)}
                        style={{ fontFamily: font.family }}
                        className={`px-3 py-1 rounded-full text-xs border transition-colors ${active
                          ? 'bg-[#6D28D9] text-white border-[#6D28D9] shadow-sm'
                          : 'ios-glass border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_2px_10px_rgba(24,12,60,0.05)] dark:![box-shadow:0_4px_12px_rgba(0,0,0,0.3)] text-[#4A4361] dark:text-[#C5BEDB] hover:text-[#14111E] dark:hover:text-white'
                          }`}
                      >
                        {font.label}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                initial="hidden"
                animate="visible"
                variants={staggerContainer}
                className="py-6 sm:py-12 space-y-8"
              >
                <motion.div variants={fadeSlideItem} className="space-y-3.5">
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
                </motion.div>

                {/* Everyday Quick Action Pills */}
                <motion.div variants={staggerContainer} className="flex flex-wrap gap-2">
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
                      <motion.button
                        key={item.id}
                        type="button"
                        variants={fadeSlideItem}
                        whileHover={{
                          y: -2,
                          scale: 1.03,
                          boxShadow: '0 8px 20px rgba(109, 40, 217, 0.14)',
                        }}
                        whileTap={{ scale: 0.94 }}
                        transition={VESPER_BOUNCE_SPRING}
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium ios-glass-card text-[#14111E] dark:text-[#F4F2FA] hover:bg-white/85 dark:hover:bg-white/[0.08]"
                      >
                        <QuickIcon className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                        <span>{item.label}</span>
                      </motion.button>
                    );
                  })}
                </motion.div>

                {/* Starter Prompts */}
                <motion.div variants={fadeSlideItem} className="space-y-2.5">
                  <span className="block text-xs font-medium text-[#645E78] dark:text-[#9E97B5]">
                    Try asking
                  </span>
                  <motion.div
                    variants={staggerContainer}
                    className="divide-y divide-black/[0.05] dark:divide-white/[0.07] rounded-3xl ios-glass-card overflow-hidden"
                  >
                    {activeWrap.starterPrompts.map((prompt) => (
                      <motion.button
                        key={prompt}
                        type="button"
                        variants={fadeSlideItem}
                        whileHover={{ x: 3 }}
                        whileTap={{ scale: 0.99 }}
                        transition={VESPER_SPRING}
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
                        className="w-full flex items-center justify-between gap-4 px-4 py-3.5 min-h-[52px] text-left text-sm text-[#1E1930] dark:text-[#E5E0F5] hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
                      >
                        <span className="leading-snug">{prompt}</span>
                        <ArrowUp
                          className="w-4 h-4 rotate-45 text-[#6D28D9] dark:text-[#A78BFA] shrink-0"
                          aria-hidden="true"
                        />
                      </motion.button>
                    ))}
                  </motion.div>
                </motion.div>
              </motion.div>
            )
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
                  <div className="flex items-center gap-2 shrink-0">
                    {onResetRoleplay && (
                      <button
                        type="button"
                        onClick={onResetRoleplay}
                        title="Reset this roleplay from the opening scene"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white/14 hover:bg-white/25 backdrop-blur-md whitespace-nowrap shrink-0 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenRoleplay}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white/18 hover:bg-white/25 backdrop-blur-md whitespace-nowrap shrink-0 transition-colors"
                    >
                      Stories
                    </button>
                  </div>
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
                  const isBeingEdited = editingMsg?.id === msg.id;
                  const branchCount = msg.branches?.length ?? 0;
                  const activeBranch = (msg.activeBranchIndex ?? 0) + 1;

                  return (
                    <motion.div
                      key={msg.id}
                      data-message-id={msg.id}
                      initial={{ opacity: 0, y: 12, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.24, ease: VESPER_EASE }}
                      className="flex justify-end"
                    >
                      <div className="group/prompt max-w-[85%] sm:max-w-[75%] space-y-1.5">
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

                        <div
                          onTouchStart={(e) => {
                            if (!isMobileTouchDevice()) return;
                            const touch = e.touches[0];
                            if (!touch) return;
                            const targetEl = e.currentTarget;
                            longPressStartRef.current = { x: touch.clientX, y: touch.clientY };
                            if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = window.setTimeout(() => {
                              longPressTimerRef.current = null;
                              const rect = targetEl.getBoundingClientRect();
                              setUserMsgMenu({
                                id: msg.id,
                                text: msg.text,
                                createdAt: msg.createdAt,
                                anchorTop: rect.top,
                                anchorBottom: rect.bottom,
                                anchorRight: rect.right,
                              });
                            }, 420);
                          }}
                          onTouchMove={(e) => {
                            if (!longPressTimerRef.current || !longPressStartRef.current) return;
                            const touch = e.touches[0];
                            if (!touch) return;
                            if (
                              Math.abs(touch.clientX - longPressStartRef.current.x) > 10 ||
                              Math.abs(touch.clientY - longPressStartRef.current.y) > 10
                            ) {
                              window.clearTimeout(longPressTimerRef.current);
                              longPressTimerRef.current = null;
                            }
                          }}
                          onTouchEnd={() => {
                            if (longPressTimerRef.current) {
                              window.clearTimeout(longPressTimerRef.current);
                              longPressTimerRef.current = null;
                            }
                          }}
                          onTouchCancel={() => {
                            if (longPressTimerRef.current) {
                              window.clearTimeout(longPressTimerRef.current);
                              longPressTimerRef.current = null;
                            }
                          }}
                          onContextMenu={(e) => {
                            if (isMobileTouchDevice()) e.preventDefault();
                          }}
                          className={`select-none md:select-text [-webkit-touch-callout:none] px-4 py-3 rounded-[22px] rounded-br-md ios-plum-button text-white text-[15px] leading-relaxed transition-shadow ${isBeingEdited ? 'ring-2 ring-[#8B5CF6]/70 ring-offset-2 ring-offset-[#F4F2FA] dark:ring-offset-[#08070D]' : ''
                            }`}
                        >
                          <p data-msg-text className="whitespace-pre-wrap select-none md:select-text [-webkit-touch-callout:none]">{msg.text}</p>
                        </div>

                        {(onEditMessage || branchCount > 1) && (
                          <div className="flex items-center justify-end gap-1.5 pr-1 md:min-h-[26px] text-[11px] text-[#645E78] dark:text-[#9E97B5]">
                            {branchCount > 1 && onSwitchBranch && (
                              <div className="inline-flex items-center gap-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] px-1 py-0.5 tabular-nums">
                                <button
                                  type="button"
                                  disabled={isStreaming || activeBranch <= 1}
                                  onClick={() => onSwitchBranch(msg.id, activeBranch - 2)}
                                  aria-label="Previous prompt version"
                                  className="p-0.5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.1] disabled:opacity-35 transition-colors"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <span className="px-1 font-medium">
                                  {activeBranch}/{branchCount}
                                </span>
                                <button
                                  type="button"
                                  disabled={isStreaming || activeBranch >= branchCount}
                                  onClick={() => onSwitchBranch(msg.id, activeBranch)}
                                  aria-label="Next prompt version"
                                  className="p-0.5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.1] disabled:opacity-35 transition-colors"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}

                            {onEditMessage && !isStreaming && (
                              <button
                                type="button"
                                onClick={() => startEditingMessage(msg.id, msg.text)}
                                aria-label="Edit prompt"
                                title="Edit prompt"
                                className="hidden md:inline-flex p-1.5 rounded-lg opacity-0 group-hover/prompt:opacity-100 focus-visible:opacity-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-opacity"
                              >
                                <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                }

                return (
                  <motion.article
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.26, ease: VESPER_EASE }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                      <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                        {activeStory ? activeStory.characterName : activeWrap.name}
                      </span>
                      {SHOW_RESPONSE_META_DETAILS && msg.mode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{getModeLabel(msg.mode)}</span>
                        </>
                      )}
                      {SHOW_RESPONSE_META_DETAILS && msg.latencyMs !== undefined && (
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
                      <div className="space-y-1.5">
                        {msg.debate && (
                          <DebateBlock
                            debate={msg.debate}
                            hasAnswer={Boolean(msg.text.trim())}
                            onRedo={onRedoDebate ? () => onRedoDebate(msg.id) : undefined}
                            onProgress={() => {
                              if (shouldAutoScrollRef.current) {
                                scrollToBottom('auto');
                              }
                            }}
                          />
                        )}
                        {msg.webSearch && <SearchProgressBlock webSearch={msg.webSearch} />}
                        {(msg.mode ?? thread.mode) !== 'instant' &&
                          !msg.debate &&
                          (Boolean(msg.thoughts) || (isLastAssistant && isStreaming && !msg.text)) && (
                            <ThinkingBlock
                              thoughts={msg.thoughts}
                              thinkingMs={msg.thinkingMs}
                              isThinking={isLastAssistant && isStreaming && !msg.text}
                            />
                          )}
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
                        ) : (msg.mode ?? thread.mode) === 'instant' ? (
                          <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
                            Generating…
                          </p>
                        ) : null}
                      </div>
                    )}

                    {msg.text && !msg.error && !(isLastAssistant && isStreaming) && (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: VESPER_EASE }}
                        className="flex items-center gap-1"
                      >
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.08 }}
                          whileTap={{ scale: 0.85 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={() => handleCopyMessage(msg.id, msg.text)}
                          aria-label={copiedId === msg.id ? 'Response copied' : 'Copy response'}
                          title={copiedId === msg.id ? 'Copied' : 'Copy'}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <motion.span
                              key="copied"
                              initial={{ scale: 0.75, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={VESPER_BOUNCE_SPRING}
                              className="inline-flex items-center justify-center"
                            >
                              <Check
                                className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA]"
                                aria-hidden="true"
                              />
                            </motion.span>
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </motion.button>

                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.08 }}
                          whileTap={{ scale: 0.85 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={() => openFeedbackSheet(msg.id, 'like')}
                          aria-label="Like response"
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-xl transition-colors ${feedbackByMsgId[msg.id] === 'like'
                            ? 'text-[#6D28D9] dark:text-[#A78BFA] bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/15'
                            : 'text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white'
                            }`}
                        >
                          <ThumbsUp
                            className={`w-3.5 h-3.5 ${feedbackByMsgId[msg.id] === 'like' ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </motion.button>

                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.08 }}
                          whileTap={{ scale: 0.85 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={() => openFeedbackSheet(msg.id, 'dislike')}
                          aria-label="Dislike response"
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-xl transition-colors ${feedbackByMsgId[msg.id] === 'dislike'
                            ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10'
                            : 'text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white'
                            }`}
                        >
                          <ThumbsDown
                            className={`w-3.5 h-3.5 ${feedbackByMsgId[msg.id] === 'dislike' ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </motion.button>

                        {isLastAssistant && !isStreaming && (
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.08 }}
                            whileTap={{ scale: 0.85 }}
                            transition={VESPER_BOUNCE_SPRING}
                            onClick={onRegenerateLast}
                            aria-label="Regenerate response"
                            title="Regenerate"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:bg-[#EFEBF9] dark:hover:bg-[#1E1A2E] hover:text-[#14111E] dark:hover:text-white transition-colors"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          </motion.button>
                        )}
                      </motion.div>
                    )}
                  </motion.article>
                );
              })}
              <div ref={feedEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Floating Frosted Glass iOS Composer with edge-only bottom fade-out */}
      <div
        ref={composerWrapperRef}
        className={`pointer-events-none absolute inset-x-0 bottom-0 px-3 sm:px-6 lg:px-10 pt-3 transition-[padding] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${keyboardOpen
          ? 'pb-2 sm:pb-5'
          : 'pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:pb-5'
          }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 vesper-bottom-scrim transition-[height] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${keyboardOpen
            ? 'h-6 sm:h-9'
            : 'h-[calc(2.5rem+env(safe-area-inset-bottom,0px))] sm:h-10'
            }`}
        />
        <div
          className={`relative z-10 max-w-3xl lg:max-w-[800px] mx-auto lg:transition-[margin-bottom] lg:duration-500 lg:ease-[cubic-bezier(0.22,1,0.36,1)] ${thread.messages.length === 0 ? 'lg:mb-[26vh]' : ''
            }`}
        >
          <AnimatePresence>
            {showScrollDown && !editingMsg && !suppressScrollDownAfterEdit && (
              <motion.button
                key="scroll-to-bottom-btn"
                type="button"
                initial={{ opacity: 0, y: 8, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.85 }}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                transition={VESPER_BOUNCE_SPRING}
                onClick={() => {
                  shouldAutoScrollRef.current = true;
                  setShowScrollDown(false);
                  scrollToBottom('smooth');
                }}
                aria-label="Scroll to latest message"
                className="pointer-events-auto absolute left-1/2 -translate-x-1/2 -top-12 w-9 h-9 rounded-full ios-glass border border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_6px_18px_rgba(24,12,60,0.08)] dark:![box-shadow:0_8px_22px_rgba(0,0,0,0.38)] flex items-center justify-center text-[#14111E] dark:text-[#F4F2FA] z-20"
              >
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {attachMenuOpen && (
              <motion.div
                ref={attachMenuRef}
                key="attach-menu"
                initial={{ opacity: 0, y: 8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.94 }}
                transition={VESPER_BOUNCE_SPRING}
                className="pointer-events-auto absolute right-1 bottom-[calc(100%+5px)] w-44 rounded-2xl ios-glass border p-1.5 shadow-2xl z-30 space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    cameraInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                >
                  <Camera className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    photoInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                >
                  <ImageIcon className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                  <span>Photos</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                >
                  <FolderOpen className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                  <span>Files</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Floating Editing Prompt Bar cleanly above the composer (overlay so it never jumps layout) */}
          <AnimatePresence>
            {editingMsg && (
              <motion.div
                key="editing-prompt-bar"
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 },
                }}
                exit={{
                  opacity: 0,
                  y: 14,
                  scale: 0.92,
                  transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                }}
                className="pointer-events-auto absolute inset-x-0 bottom-[calc(100%+8px)] z-20 flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-2xl ios-glass border shadow-sm origin-bottom will-change-transform"
              >
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-[#6D28D9] dark:text-[#C4B5FD] shrink-0">
                    Editing
                  </span>
                  <span className="text-xs text-[#4A4361] dark:text-[#B9B2CE] truncate">
                    {editingMsg.originalText}
                  </span>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={cancelEditingMessage}
                  aria-label="Cancel editing prompt"
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[#645E78] dark:text-[#A39CB9] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showModePill && !editingMsg && !voiceActive && (
                <motion.div
                  key="floating-mode-pill"
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: VESPER_EASE }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="pointer-events-auto absolute inset-x-0 mx-auto w-fit bottom-[calc(100%+4px)] md:bottom-[calc(100%+8px)] z-20 overflow-hidden inline-flex items-center rounded-full ios-glass-composer ![box-shadow:0_6px_18px_rgba(24,12,60,0.08)] dark:![box-shadow:0_8px_22px_rgba(0,0,0,0.38)] p-0.5"
                >
                  {EXPERIMENTAL_PILL_AURORA_BG && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 220 44"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 w-full h-full z-20"
                    >
                      <circle cx="18" cy="12" r="1.1" fill="#A78BFA" className="vesper-star" style={{ animationDelay: '0s' }} />
                      <circle cx="46" cy="30" r="0.9" fill="#DDD6FE" className="vesper-star" style={{ animationDelay: '0.5s' }} />
                      <circle cx="78" cy="10" r="1.2" fill="#7DD3FC" className="vesper-star" style={{ animationDelay: '1.1s' }} />
                      <circle cx="110" cy="32" r="1" fill="#C4B5FD" className="vesper-star" style={{ animationDelay: '1.6s' }} />
                      <circle cx="144" cy="11" r="1.15" fill="#93C5FD" className="vesper-star" style={{ animationDelay: '0.8s' }} />
                      <circle cx="176" cy="28" r="0.95" fill="#DDD6FE" className="vesper-star" style={{ animationDelay: '2.1s' }} />
                      <circle cx="202" cy="14" r="1.1" fill="#A78BFA" className="vesper-star" style={{ animationDelay: '1.4s' }} />
                    </svg>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      if (keyboardOpen) e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setWebSearchEnabled((prev) => !prev);
                    }}
                    aria-pressed={webSearchEnabled}
                    className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${webSearchEnabled
                      ? 'bg-[#6D28D9] text-white shadow-sm'
                      : 'text-[#4A4361] dark:text-[#C5BEDB] hover:text-[#14111E] dark:hover:text-[#F4F2FA]'
                      }`}
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <span>Web</span>
                  </button>
                  <span className="relative z-10 h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.12] mx-0.5" aria-hidden="true" />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      if (keyboardOpen) e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDebateEnabled((prev) => !prev);
                    }}
                    aria-pressed={debateEnabled}
                    className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${debateEnabled
                      ? 'bg-[#6D28D9] text-white shadow-sm'
                      : 'text-[#4A4361] dark:text-[#C5BEDB] hover:text-[#14111E] dark:hover:text-[#F4F2FA]'
                      }`}
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    <span>Debate</span>
                  </button>
                </motion.div>
              )}
          </AnimatePresence>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, ease: VESPER_EASE }}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('button, a, input, textarea')) return;
              textareaRef.current?.focus();
            }}
            className="relative pointer-events-auto rounded-[28px] ios-glass-composer vesper-chat-composer p-2.5 sm:p-3 space-y-2 focus-within:ring-2 focus-within:ring-[#6D28D9]/25 dark:focus-within:ring-[#8B5CF6]/35 transition-shadow cursor-text"
          >
            {showPrismIntro && <span aria-hidden="true" className="vesper-prism-ring !m-0" />}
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
                className={`flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl text-xs tabular-nums ${atQuotaLimit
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

            {/* Hidden File Inputs (triggered by Attach Menu) */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.py,.html,.css,image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {enhanceError && (
              <p className="px-2 text-xs text-rose-600 dark:text-rose-400">{enhanceError}</p>
            )}

            <AnimatePresence>
              {attachment && (
                <motion.div
                  key="attachment-preview"
                  initial={{ opacity: 0, y: 8, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={VESPER_SPRING}
                  className="px-1 flex items-center gap-2"
                >
                  <div className="relative inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-xl bg-[#F4F1FA] dark:bg-[#1D192B] border border-[#E5DFF3] dark:border-[#2C2642]">
                    {attachment.mimeType.startsWith('image/') ? (
                      <img
                        src={attachment.previewUrl}
                        alt={attachment.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" aria-hidden="true" />
                      </div>
                    )}
                    <span className="text-xs text-[#14111E] dark:text-[#F4F2FA] max-w-[160px] truncate">
                      {attachment.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachment(undefined)}
                      aria-label="Remove attached file"
                      className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-[#645E78] hover:text-[#14111E] dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Full-Width Composer Input + Controls Below (or Active Real-Time Voice Dictation Bar) */}
            <AnimatePresence mode="wait" initial={false}>
              {voiceActive ? (
                <VoiceDictationBar
                  key="voice-dictation-bar"
                  onCancel={() => setVoiceActive(false)}
                  onError={(msg) => setEnhanceError(msg)}
                  onComplete={(transcript) => {
                    setVoiceActive(false);
                    if (transcript) {
                      setDraft((prev) => {
                        const base = prev.trim();
                        return base ? `${base} ${transcript}` : transcript;
                      });
                    }
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                />
              ) : (
                <motion.div
                  key="text-composer-body"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: VESPER_EASE }}
                  className="space-y-1.5"
                >
                  {/* Full-width roomy textarea */}
                  <label htmlFor="vesper-chat-input" className="block w-full">
                    <span className="sr-only">Message input</span>
                    <textarea
                      id="vesper-chat-input"
                      ref={textareaRef}
                      rows={1}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onFocus={() => {
                        setComposerFocused(true);
                        if (window.innerWidth < 768) setKeyboardOpen(true);
                      }}
                      onBlur={() => {
                        setComposerFocused(false);
                        const vv = window.visualViewport;
                        const stillOpen =
                          vv && window.innerWidth < 768
                            ? maxViewportHeightRef.current - vv.height > 110
                            : false;
                        setKeyboardOpen(stillOpen);
                      }}
                      onKeyDown={handleKeyDown}
                      enterKeyHint={isMobileTouchDevice() ? 'enter' : settings.enterToSend ? 'send' : 'enter'}
                      placeholder={
                        atQuotaLimit
                          ? isSignedIn
                            ? 'Monthly limit reached — upgrade plan to continue…'
                            : '24h guest limit reached — sign in with Google to continue…'
                          : activeStory
                            ? `Reply to ${activeStory.characterName}…`
                            : 'Message Veloris…'
                      }
                      className="w-full resize-none bg-transparent px-2.5 pt-1.5 pb-1 min-h-[44px] text-[16px] sm:text-[15px] leading-relaxed text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78] dark:placeholder:text-[#9E97B5] focus:outline-none max-h-[160px] transition-[height] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                    />
                  </label>

                  {/* Bottom Action Row: Model + Depth on left | Attach + Mic + Send on right */}
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {activeStory ? (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.94 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={() => {
                            setModelSheetPage('depth');
                            setWrapSheetOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium ios-glass border border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_2px_10px_rgba(24,12,60,0.05)] dark:![box-shadow:0_4px_14px_rgba(0,0,0,0.32)] text-[#5B21B6] dark:text-[#DDD6FE] whitespace-nowrap shrink-0"
                        >
                          <Clapperboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="max-w-[96px] truncate">{activeStory.characterName}</span>
                          <span aria-hidden="true" className="opacity-45">·</span>
                          <span className="text-[#4A4361] dark:text-[#D5CEE8]">{EFFORT_LABELS[effortLevel]}</span>
                          <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                        </motion.button>
                      ) : (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.94 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={() => {
                            setModelSheetPage('main');
                            setWrapSheetOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium ios-glass border border-black/[0.07] dark:border-white/[0.14] ![box-shadow:0_2px_10px_rgba(24,12,60,0.05)] dark:![box-shadow:0_4px_14px_rgba(0,0,0,0.32)] text-[#5B21B6] dark:text-[#DDD6FE] whitespace-nowrap shrink-0"
                        >
                          <WrapIcon name="sparkles" variant="whiteBg" className="w-3.5 h-3.5 shrink-0" />
                          <span>Veloris</span>
                          <span aria-hidden="true" className="opacity-45">·</span>
                          <span className="text-[#4A4361] dark:text-[#D5CEE8]">{EFFORT_LABELS[effortLevel]}</span>
                          <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                        </motion.button>
                      )}
                    </div>

                    {/* Native label spanning the gap so tapping empty toolbar opens the mobile keyboard */}
                    <label
                      htmlFor="vesper-chat-input"
                      className="flex-1 min-h-[36px] cursor-text"
                      aria-hidden="true"
                    />

                    <div className="flex items-center gap-0.5 shrink-0">
                      <motion.button
                        type="button"
                        data-attach-menu-trigger="true"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.92 }}
                        transition={VESPER_BOUNCE_SPRING}
                        onClick={() => {
                          if (authReady && !isSignedIn) {
                            onRequireSignIn('Sign in with Google to attach files. Incognito Chat is text-only (10 messages / 24h).');
                            return;
                          }
                          setAttachMenuOpen((prev) => !prev);
                        }}
                        aria-label={isSignedIn ? 'Attach file' : 'Sign in to attach file'}
                        aria-expanded={attachMenuOpen}
                        title={isSignedIn ? 'Attach image, photo, or file' : 'Incognito Chat is text-only · Sign in to attach files'}
                        className={`min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${!authReady || isSignedIn
                          ? 'text-[#645E78] dark:text-[#9E97B5] hover:bg-[#F3EFFD] dark:hover:bg-[#231D3A] hover:text-[#6D28D9] dark:hover:text-[#A78BFA]'
                          : 'text-[#645E78]/45 dark:text-[#9E97B5]/45 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                          }`}
                      >
                        <Paperclip className="w-4 h-4" aria-hidden="true" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.92 }}
                        transition={VESPER_BOUNCE_SPRING}
                        onClick={() => {
                          setEnhanceError(null);
                          setAttachMenuOpen(false);
                          setVoiceActive(true);
                        }}
                        disabled={isStreaming}
                        aria-label="Start voice dictation"
                        title="Voice dictation"
                        className="min-h-[38px] min-w-[36px] mr-1 flex items-center justify-center rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:bg-[#F3EFFD] dark:hover:bg-[#231D3A] hover:text-[#6D28D9] dark:hover:text-[#A78BFA] transition-colors shrink-0"
                      >
                        <Mic className="w-4 h-4" aria-hidden="true" />
                      </motion.button>

                      {isStreaming ? (
                        <motion.button
                          key="stop-btn"
                          type="button"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.9 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={onStopStreaming}
                          aria-label="Stop generating"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl bg-[#14111E] dark:bg-[#F4F2FA] text-white dark:text-[#14111E] shrink-0"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        </motion.button>
                      ) : (
                        <motion.button
                          key="send-btn"
                          type="button"
                          whileHover={draft.trim() || attachment ? { scale: 1.06 } : undefined}
                          whileTap={draft.trim() || attachment ? { scale: 0.9 } : undefined}
                          animate={{ scale: draft.trim() || attachment ? 1 : 0.96 }}
                          transition={VESPER_BOUNCE_SPRING}
                          onClick={handleSubmit}
                          disabled={!draft.trim() && !attachment}
                          aria-label="Send message"
                          className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-2xl shrink-0 ${!draft.trim() && !attachment
                            ? 'bg-[#E2DDF0] dark:bg-white/[0.08] text-[#8E87A3] dark:text-[#645E78]'
                            : 'ios-plum-button text-white shadow-[0_6px_18px_rgba(109,40,217,0.28)]'
                            }`}
                        >
                          <ArrowUp className="w-4.5 h-4.5" aria-hidden="true" />
                        </motion.button>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>

      {/* Unified Bottom Sheet: Model Picker + Effort */}
      <IosBottomSheet
        open={wrapSheetOpen}
        onClose={() => {
          setWrapSheetOpen(false);
          setModelSheetPage('main');
        }}
        onBack={modelSheetPage === 'depth' ? () => setModelSheetPage('main') : undefined}
        title={modelSheetPage === 'depth' ? 'Effort' : 'Model'}
        centerTitle
        hideHeaderDivider
      >
        <AnimatePresence mode="wait" initial={false}>
          {modelSheetPage === 'main' ? (
            <motion.div
              key="sheet-models"
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.1, ease: VESPER_EASE }}
              className="space-y-2"
            >
              {/* Grouped Model List (background break between rows, no divider line) */}
              <div className="rounded-2xl overflow-hidden space-y-[2px]">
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
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white/85 dark:bg-[#1E1930]/85 transition-colors ${selected
                        ? 'cursor-pointer hover:bg-white dark:hover:bg-[#26203D]'
                        : 'opacity-80 select-none'
                        }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                          {model.name}
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                          {model.tagline}
                        </p>
                      </div>

                      {selected ? (
                        <Check
                          className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5] shrink-0">
                          Coming soon
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Effort */}
              <div className="rounded-2xl bg-white/85 dark:bg-[#1E1930]/85 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setModelSheetPage('depth')}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-black/[0.025] dark:hover:bg-white/[0.04] transition-colors duration-100 text-left"
                >
                  <span className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                    Effort
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD] shrink-0 capitalize">
                    <span>{effortLevel}</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>
              </div>

              {/* More Models */}
              <div className="rounded-2xl bg-white/85 dark:bg-[#1E1930]/85 overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 opacity-70 select-none">
                  <span className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                    More models
                  </span>
                  <span className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5]">
                    Coming soon
                  </span>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="sheet-depth"
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 8 }}
              transition={{ duration: 0.1, ease: VESPER_EASE }}
              className="space-y-3"
            >
              <div className="rounded-2xl bg-white/85 dark:bg-[#1E1930]/85 overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {(
                  [
                    { id: 'low', label: 'Low', mode: 'instant' },
                    { id: 'medium', label: 'Medium', mode: 'balanced' },
                    { id: 'high', label: 'High', mode: 'deep' },
                    { id: 'extra', label: 'Extra', mode: 'deep' },
                    { id: 'max', label: 'Max', mode: 'deep' },
                  ] as const
                ).map((item) => {
                  const selected = effortLevel === item.id;
                  const hasBirthdayPass = item.mode === 'deep' && deepPassesRemaining > 0;
                  const locked = !canUseReasoningMode(planId, item.mode) && !hasBirthdayPass;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setWrapSheetOpen(false);
                        setModelSheetPage('main');
                        if (locked) {
                          onOpenBilling();
                          return;
                        }
                        setEffortLevel(item.id);
                        if (onChangeEffort) {
                          onChangeEffort(item.id, item.mode);
                        } else {
                          onChangeMode(item.mode);
                        }
                      }}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          {item.label}
                        </span>
                        {locked && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6D28D9] dark:text-[#C4B5FD]">
                            · <Lock className="w-3 h-3" aria-hidden="true" /> Plus
                          </span>
                        )}
                      </div>
                      {selected && (
                        <Check
                          className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <p className="px-1 text-xs text-[#645E78] dark:text-[#9E97B5] leading-relaxed">
                Higher effort produces more thoughtful, thorough replies—ideal for big decisions and detailed writing.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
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

      <IosBottomSheet
        open={Boolean(feedbackSheet)}
        onClose={() => {
          if (!feedbackSubmitting) setFeedbackSheet(null);
        }}
        title="Submit feedback"
      >
        <div className="space-y-4">
          {feedbackSheet?.rating === 'dislike' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#14111E] dark:text-[#F4F2FA]">
                What type of issue?
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DISLIKE_ISSUE_OPTIONS.map((issue) => {
                  const selected = feedbackIssue === issue;
                  return (
                    <motion.button
                      key={issue}
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      transition={VESPER_BOUNCE_SPRING}
                      onClick={() => setFeedbackIssue(issue)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${selected
                        ? 'bg-[#6D28D9] text-white border-[#6D28D9] shadow-sm'
                        : 'bg-black/[0.03] dark:bg-white/[0.05] border-black/[0.07] dark:border-white/[0.09] text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.06] dark:hover:bg-white/[0.09]'
                        }`}
                    >
                      {issue}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="vesper-feedback-details"
              className="block text-xs font-medium text-[#14111E] dark:text-[#F4F2FA]"
            >
              Details <span className="text-[#645E78] dark:text-[#9E97B5] font-normal">(optional)</span>
            </label>
            <textarea
              id="vesper-feedback-details"
              rows={3}
              maxLength={1000}
              value={feedbackDetails}
              onChange={(e) => {
                setFeedbackDetails(e.target.value);
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 200)}px`;
              }}
              placeholder={
                feedbackSheet?.rating === 'like'
                  ? 'What made this reply helpful or accurate?'
                  : 'Tell us what went wrong or what you expected instead...'
              }
              className="w-full rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed bg-white/70 dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78]/80 dark:placeholder:text-[#9E97B5]/70 focus:border-[#6D28D9] focus:outline-none transition-colors resize-none overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-h-[88px] max-h-[200px]"
            />
          </div>

          <p className="text-[11.5px] leading-relaxed text-[#645E78] dark:text-[#9E97B5]">
            Submitting this feedback shares this conversation with Cloudline to help improve Vesper&apos;s quality and reliability.{' '}
            <button
              type="button"
              onClick={(e) => e.preventDefault()}
              className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
            >
              Learn more
            </button>
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={feedbackSubmitting}
              onClick={() => setFeedbackSheet(null)}
              className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
            >
              Cancel
            </button>
            <motion.button
              type="button"
              disabled={feedbackSubmitting}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={VESPER_BOUNCE_SPRING}
              onClick={() => void handleSubmitFeedback()}
              className="px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold ios-plum-button text-white"
            >
              {feedbackSubmitting ? 'Submitting…' : 'Submit'}
            </motion.button>
          </div>
        </div>
      </IosBottomSheet>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {userMsgMenu && (
              <div className="fixed inset-0 z-[80]">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: VESPER_EASE }}
                  className="fixed inset-0 bg-transparent"
                  onClick={() => setUserMsgMenu(null)}
                />
                {(() => {
                  const menuHeight = 184;
                  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
                  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
                  const fitsBelow = userMsgMenu.anchorBottom + 8 + menuHeight < vh - 16;
                  const right = Math.max(12, vw - userMsgMenu.anchorRight);
                  const posStyle = fitsBelow
                    ? { top: userMsgMenu.anchorBottom + 8, right }
                    : { bottom: vh - userMsgMenu.anchorTop + 8, right };
                  return (
                    <motion.div
                      initial={{ scale: 0.92, y: fitsBelow ? -4 : 4 }}
                      animate={{ scale: 1, y: 0 }}
                      exit={{ scale: 0.94, y: fitsBelow ? -4 : 4, opacity: 0 }}
                      transition={VESPER_BOUNCE_SPRING}
                      onClick={(e) => e.stopPropagation()}
                      style={posStyle}
                      className={`fixed z-10 w-max min-w-[176px] rounded-[22px] ios-glass-composer border shadow-2xl overflow-hidden will-change-transform ${fitsBelow ? 'origin-top-right' : 'origin-bottom-right'
                        }`}
                    >
                      <div className="px-4 py-2.5 text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5] tabular-nums border-b border-black/[0.06] dark:border-white/[0.08]">
                        {(() => {
                          const d = new Date(userMsgMenu.createdAt);
                          const now = new Date();
                          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                          const yesterdayStart = todayStart - 86400000;
                          const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
                          if (d.getTime() >= todayStart) return timeStr;
                          if (d.getTime() >= yesterdayStart) return `Yesterday, ${timeStr}`;
                          const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
                          return `${dateStr}, ${timeStr}`;
                        })()}
                      </div>

                      <div className="p-1.5 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyMessage(userMsgMenu.id, userMsgMenu.text);
                            setUserMsgMenu(null);
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                        >
                          <Copy className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                          <span>Copy</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const text = userMsgMenu.text;
                            setUserMsgMenu(null);
                            setSelectTextContent(text);
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                        >
                          <Type className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                          <span>Select text</span>
                        </button>

                        {onEditMessage && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => {
                              const { id, text } = userMsgMenu;
                              setUserMsgMenu(null);
                              startEditingMessage(id, text);
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors text-left"
                          >
                            <PenLine className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                            <span>Edit message</span>
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })()}
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      <IosBottomSheet
        open={selectTextContent !== null}
        onClose={() => setSelectTextContent(null)}
        title="Select text"
        hideHandle
        showCloseButton
        fullScreen
        hideHeaderDivider
      >
        <textarea
          readOnly
          value={selectTextContent ?? ''}
          rows={12}
          aria-label="Selectable message text"
          className="w-full min-h-[60vh] bg-transparent border-0 p-0 text-[15px] leading-relaxed text-[#14111E] dark:text-[#F4F2FA] focus:outline-none resize-none select-text"
        />
      </IosBottomSheet>

    </div>
  );
}
