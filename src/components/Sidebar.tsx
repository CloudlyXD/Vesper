import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import {
  Clapperboard,
  Pin,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatThread, TabId, UserProfile } from '../types';
import { filterThreads } from '../utils/wraps';
import { isRoleplayThreadId } from '../data/modelsAndStories';
import { VESPER_BOUNCE_SPRING, VESPER_EASE, VESPER_SPRING } from '../utils/motion';
import { SidebarSlideIcon, VesperChatsMark, WrapIcon } from './WrapIcon';

const SHOW_SIDEBAR_NEW_CHAT_BUTTON = false;

interface SidebarProps {
  threads: ChatThread[];
  activeThreadId: string;
  activeTab: TabId;
  profile: UserProfile | null;
  isSignedIn: boolean;
  authReady: boolean;
  onSelectTab: (tab: TabId) => void;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onTogglePin: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onOpenSettings: () => void;
  onRequireSignIn: (reason?: string) => void;
  onSignOut: () => Promise<void>;
  mobileOpen: boolean;
  desktopOpen: boolean;
  onCloseDesktop?: () => void;
  isOnEmptyNewChat?: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  threads,
  activeThreadId,
  activeTab,
  profile,
  isSignedIn,
  authReady,
  onSelectTab,
  onSelectThread,
  onNewThread,
  onTogglePin,
  onDeleteThread,
  onOpenSettings,
  onRequireSignIn,
  onSignOut,
  mobileOpen,
  desktopOpen,
  onCloseDesktop,
  isOnEmptyNewChat = false,
  onCloseMobile,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [pendingDeleteThread, setPendingDeleteThread] = useState<ChatThread | null>(null);
  // Only general (non-RP) threads with real content belong in sidebar history
  const savedThreads = threads.filter(
    (t) =>
      t.kind !== 'roleplay' &&
      !isRoleplayThreadId(t.wrapId) &&
      !t.storyId &&
      (t.messages.length > 0 || (t.messageCount ?? 0) > 0),
  );
  const filtered = filterThreads(savedThreads, search);
  const pinnedThreads = filtered.filter((t) => t.pinned);
  const regularThreads = filtered.filter((t) => !t.pinned);
  const drawerX = useMotionValue(0);
  const touchSwipeRef = useRef<{ x: number; y: number; startedAt: number; locking: 'none' | 'x' | 'y' } | null>(null);

  useEffect(() => {
    if (mobileOpen) {
      drawerX.set(0);
    }
  }, [mobileOpen, drawerX]);

  useEffect(() => {
    if (!pendingDeleteThread) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingDeleteThread(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDeleteThread]);

  const renderThreadRow = (thread: ChatThread, idx: number) => {
    const active = thread.id === activeThreadId;
    return (
      <motion.div
        key={thread.id}
        layout="position"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -12, scale: 0.96 }}
        transition={{
          duration: 0.22,
          delay: Math.min(idx, 6) * 0.025,
          ease: VESPER_EASE,
        }}
        className={`group relative flex items-center gap-1 rounded-2xl transition-colors ${active
          ? ''
          : 'border border-transparent hover:bg-white/45 dark:hover:bg-white/[0.04]'
          }`}
      >
        {active && (
          <motion.span
            layoutId="sidebar-active-thread"
            transition={VESPER_SPRING}
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-white/85 dark:bg-white/[0.09] shadow-[0_2px_12px_rgba(36,18,82,0.06),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] border border-white/80 dark:border-white/10"
          />
        )}
        <button
          type="button"
          title={thread.title}
          onClick={() => {
            onSelectThread(thread.id);
            onCloseMobile();
          }}
          className="relative z-10 flex-1 min-w-0 flex items-start gap-2.5 px-3 py-2.5 min-h-[48px] text-left rounded-2xl focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
        >
          <span
            className={`relative mt-0.5 w-8 h-8 rounded-[12px] flex items-center justify-center shrink-0 transition-transform group-hover:scale-[1.03] ${active
              ? 'ios-plum-button text-white shadow-[0_4px_12px_rgba(109,40,217,0.28)]'
              : 'bg-gradient-to-br from-white/90 to-[#F3EFFC]/80 dark:from-white/[0.09] dark:to-white/[0.03] text-[#6D28D9] dark:text-[#A78BFA] border border-white/80 dark:border-white/[0.1] shadow-[0_1px_4px_rgba(36,18,82,0.05)]'
              }`}
          >
            <WrapIcon name="sparkles" active={active} variant="whiteBg" className="w-4 h-4" />
            {active && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#151122]"
              />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-[#14111E] dark:text-[#F4F2FA] truncate">
              {thread.title}
            </span>
            <span className="block text-[11px] text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5">
              Veloris
            </span>
          </span>
        </button>

        <div className="relative z-20 flex lg:hidden lg:group-hover:flex lg:group-focus-within:flex lg:absolute lg:right-2 lg:top-2 lg:rounded-xl lg:bg-white/92 lg:dark:bg-[#1E1930]/95 lg:backdrop-blur-md lg:shadow-sm lg:border lg:border-black/[0.06] lg:dark:border-white/[0.1] items-center pr-1 lg:p-0.5 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            transition={VESPER_BOUNCE_SPRING}
            onClick={() => onTogglePin(thread.id)}
            aria-label={
              thread.pinned
                ? `Unpin thread ${thread.title}`
                : `Pin thread ${thread.title}`
            }
            className={`min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg transition-colors ${thread.pinned
              ? 'text-[#6D28D9] dark:text-[#A78BFA]'
              : 'text-[#645E78] dark:text-[#9E97B5] hover:text-[#14111E] dark:hover:text-white'
              }`}
          >
            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            transition={VESPER_BOUNCE_SPRING}
            onClick={() => setPendingDeleteThread(thread)}
            aria-label={`Delete thread ${thread.title}`}
            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-[#645E78] dark:text-[#9E97B5] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.button>
        </div>
      </motion.div>
    );
  };

  const sidebarBody = (
    <div className="flex flex-col h-full ios-glass-sidebar">
      <div className={`p-4 space-y-3 border-b border-black/[0.05] dark:border-white/[0.07] ${onCloseDesktop ? 'lg:pt-[9px]' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          {onCloseDesktop && (
            <button
              type="button"
              aria-label="Close sidebar"
              aria-expanded={desktopOpen}
              title="Close sidebar"
              onClick={onCloseDesktop}
              className="hidden lg:flex ml-0.5 size-[38px] items-center justify-center rounded-full text-[#241c38] dark:text-[#f7f5ff] hover:bg-violet-950/10 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-violet-500"
            >
              <SidebarSlideIcon className="size-5" />
            </button>
          )}
          <div className={`flex items-center gap-2 min-w-0 ${onCloseDesktop ? 'lg:hidden' : ''}`}>
            <VesperChatsMark className="w-6 h-6 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight truncate">
              Chats
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {SHOW_SIDEBAR_NEW_CHAT_BUTTON && (
            <motion.button
              type="button"
              disabled={isOnEmptyNewChat}
              whileHover={isOnEmptyNewChat ? undefined : { scale: 1.04 }}
              whileTap={isOnEmptyNewChat ? undefined : { scale: 0.94 }}
              transition={VESPER_BOUNCE_SPRING}
              onClick={() => {
                onNewThread();
                onCloseMobile();
              }}
              aria-label="Start new chat thread"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isOnEmptyNewChat
                  ? 'bg-black/[0.05] dark:bg-white/[0.07] text-[#8E87A3] dark:text-[#645E78] cursor-default opacity-75'
                  : 'ios-plum-button text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New</span>
            </motion.button>
            )}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close threads drawer"
              className="lg:hidden size-[44px] -mr-1 flex items-center justify-center rounded-full text-[#413C50] dark:text-[#E4E1EE] focus-visible:outline-2 focus-visible:outline-violet-500"
            >
              <span className="ios-glass mobile-header-pill size-[38px] rounded-full border grid place-items-center transition-transform active:scale-95">
                <X className="size-5" aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>

        <label className="relative block">
          <span className="sr-only">Search threads</span>
          <Search
            className="w-3.5 h-3.5 text-[#645E78] dark:text-[#9E97B5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations"
            className="w-full h-10 pl-8 pr-3 rounded-xl text-xs bg-[#E8E3F4]/65 dark:bg-white/[0.06] text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78] dark:placeholder:text-[#9E97B5] border border-white/50 dark:border-white/[0.06] focus:border-[#6D28D9]/45 focus:bg-white/85 dark:focus:bg-white/[0.1] focus:outline-none transition-all"
          />
        </label>

        {/* Roleplay Theater Entry (separated from General Chat history) */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.015 }}
          whileTap={{ scale: 0.96 }}
          transition={VESPER_BOUNCE_SPRING}
          onClick={() => {
            onSelectTab('roleplay');
          }}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[40px] rounded-xl text-xs font-medium transition-colors ${activeTab === 'roleplay'
            ? 'bg-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.35)]'
            : 'bg-white/65 dark:bg-white/[0.06] text-[#14111E] dark:text-[#F4F2FA] border border-white/70 dark:border-white/[0.08] hover:bg-white/90 dark:hover:bg-white/[0.1]'
            }`}
        >
          <span className="flex items-center gap-2">
            <Clapperboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Roleplay Theater</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider leading-none border ${activeTab === 'roleplay'
              ? 'bg-amber-300/22 text-amber-200 border-amber-300/35'
              : 'bg-amber-500/14 text-amber-800 border-amber-600/25 dark:bg-amber-400/16 dark:text-amber-300 dark:border-amber-400/30'
              }`}
          >
            Beta
          </span>
        </motion.button>
      </div>

      <div className="flex-1 overflow-y-auto vesper-scroll-inset [scrollbar-gutter:stable] pl-2.5 pr-1.5 py-2.5 space-y-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
              {search.trim() ? 'No matching conversations' : 'No conversations yet'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {pinnedThreads.length > 0 && (
              <div className="space-y-1">
                <div className="px-2.5 pt-1 pb-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#645E78] dark:text-[#9E97B5]">
                  <Pin className="w-3 h-3 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
                  <span>Pinned</span>
                </div>
                <AnimatePresence initial={false}>
                  {pinnedThreads.map((thread, idx) => renderThreadRow(thread, idx))}
                </AnimatePresence>
              </div>
            )}

            {pinnedThreads.length > 0 && regularThreads.length > 0 && (
              <div
                aria-hidden="true"
                className="h-px bg-black/[0.06] dark:bg-white/[0.08] mx-2 my-1.5"
              />
            )}

            {regularThreads.length > 0 && (
              <div className="space-y-1">
                {pinnedThreads.length > 0 && (
                  <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#645E78] dark:text-[#9E97B5]">
                    Chats
                  </div>
                )}
                <AnimatePresence initial={false}>
                  {regularThreads.map((thread, idx) => renderThreadRow(thread, idx))}
                </AnimatePresence>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clean Account Footer */}
      <div className="p-3 border-t border-black/[0.05] dark:border-white/[0.07]">
        {isSignedIn && profile ? (
          <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/75 dark:bg-white/[0.055] border border-white/80 dark:border-white/[0.08] shadow-[0_2px_10px_rgba(36,18,82,0.04)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.28)]">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/80 dark:border-white/15"
              />
            ) : (
              <div className="w-9 h-9 rounded-full ios-plum-button text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {profile.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate leading-tight">
                {profile.displayName}
              </p>
              <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5 leading-tight">
                {profile.email}
              </p>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile();
                }}
                aria-label="Settings"
                title="Settings"
                className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl transition-colors ${activeTab === 'settings'
                  ? 'bg-[#6D28D9]/14 text-[#6D28D9] dark:text-[#DDD6FE]'
                  : 'text-[#645E78] dark:text-[#9E97B5] hover:text-[#14111E] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                  }`}
              >
                <SettingsIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : !authReady || isSignedIn ? (
          <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.05] border border-white/80 dark:border-white/[0.08] animate-pulse">
            <div className="w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/[0.08] shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-24 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-2.5 w-32 rounded bg-black/[0.04] dark:bg-white/[0.06]" />
            </div>
          </div>
        ) : (
          <div className="p-2.5 rounded-2xl bg-white/75 dark:bg-white/[0.055] border border-white/80 dark:border-white/[0.08] shadow-[0_2px_10px_rgba(36,18,82,0.04)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.28)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate leading-tight">
                  Guest
                </p>
                <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5 leading-tight">
                  Sign in to sync your chats
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile();
                }}
                aria-label="Settings"
                title="Settings"
                className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl transition-colors shrink-0 ${activeTab === 'settings'
                  ? 'bg-[#6D28D9]/14 text-[#6D28D9] dark:text-[#DDD6FE]'
                  : 'text-[#645E78] dark:text-[#9E97B5] hover:text-[#14111E] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                  }`}
              >
                <SettingsIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onRequireSignIn('Sign in with Google to sync chats, custom wraps, and image uploads.');
                onCloseMobile();
              }}
              className="w-full px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold ios-plum-button text-white transition-all active:scale-[0.98]"
            >
              Sign in with Google
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    drawerX.stop();
    touchSwipeRef.current = { x: t.clientX, y: t.clientY, startedAt: Date.now(), locking: 'none' };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = touchSwipeRef.current;
    const t = e.touches[0];
    if (!state || !t) return;
    const dx = t.clientX - state.x;
    const dy = t.clientY - state.y;

    if (state.locking === 'none') {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        state.locking = Math.abs(dx) > Math.abs(dy) * 1.25 && dx < 0 ? 'x' : 'y';
      }
    }

    if (state.locking === 'x') {
      drawerX.set(Math.min(0, dx));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!state || state.locking !== 'x') {
      animate(drawerX, 0, { type: 'tween', duration: 0.18, ease: [0.22, 1, 0.36, 1] });
      return;
    }
    const t = e.changedTouches[0];
    const dx = t ? t.clientX - state.x : drawerX.get();
    const elapsed = Math.max(1, Date.now() - state.startedAt);
    const velocity = (dx / elapsed) * 1000;

    if (dx < -65 || velocity < -380) {
      void animate(drawerX, -340, {
        type: 'tween',
        duration: 0.14,
        ease: [0.22, 1, 0.36, 1],
      }).then(() => {
        onCloseMobile();
      });
    } else {
      animate(drawerX, 0, { type: 'tween', duration: 0.18, ease: [0.22, 1, 0.36, 1] });
    }
  };

  return (
    <>
      {/* Desktop collapsible sidebar (like Claude) */}
      <aside
        aria-label="Conversation history"
        aria-hidden={!desktopOpen}
        inert={!desktopOpen}
        className={`hidden lg:block shrink-0 h-full overflow-hidden ${onCloseDesktop ? '' : 'lg:pt-14'} transition-[width,opacity] duration-200 ease-out ${desktopOpen ? 'w-[280px] opacity-100' : 'w-0 opacity-0 pointer-events-none'
          }`}
      >
        <div className="w-[280px] h-full">
          {sidebarBody}
        </div>
      </aside>

      {/* Mobile slideable drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Conversations drawer"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-[#14111E]/20"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{ x: drawerX }}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
              className="relative z-10 w-[84vw] max-w-[320px] h-full shadow-2xl will-change-transform"
            >
              {sidebarBody}
              {/* Subtle right-edge grab indicator */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 right-1.5 w-1 h-10 rounded-full bg-[#14111E]/15 dark:bg-white/20"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Centered Floating Delete Confirmation Dialog */}
      <AnimatePresence>
        {pendingDeleteThread && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-chat-title"
            aria-describedby="delete-chat-desc"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: VESPER_EASE }}
              onClick={() => setPendingDeleteThread(null)}
              className="fixed inset-0 bg-[#14111E]/38 dark:bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 6 }}
              transition={VESPER_BOUNCE_SPRING}
              className="relative z-10 w-full max-w-sm rounded-[24px] ios-glass-composer p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/12 dark:bg-rose-400/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4.5 h-4.5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2
                    id="delete-chat-title"
                    className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight"
                  >
                    Delete conversation?
                  </h2>
                  <p className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5">
                    {pendingDeleteThread.title}
                  </p>
                </div>
              </div>

              <p
                id="delete-chat-desc"
                className="text-[13px] text-[#4A4361] dark:text-[#C5BEDB] leading-relaxed"
              >
                This permanently deletes this conversation and all of its messages. This action cannot be undone.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() => setPendingDeleteThread(null)}
                  className="px-4 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-medium bg-black/[0.05] dark:bg-white/[0.08] text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.09] dark:hover:bg-white/[0.13] transition-colors"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() => {
                    onDeleteThread(pendingDeleteThread.id);
                    setPendingDeleteThread(null);
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-[0_6px_18px_rgba(225,29,72,0.28)] transition-colors"
                >
                  Delete
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
