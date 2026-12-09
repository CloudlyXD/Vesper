import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { CreditCard, LogOut, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import type { ChatThread, UserProfile, WrapPersona } from '../types';
import { getPlanById, getUsageStatus } from '../utils/billing';
import { filterThreads } from '../utils/wraps';
import { VesperChatsMark, WrapIcon } from './WrapIcon';
import type { GuestQuotaStatus } from '../lib/guestFingerprint';

interface SidebarProps {
  threads: ChatThread[];
  activeThreadId: string;
  wraps: WrapPersona[];
  profile: UserProfile | null;
  isSignedIn: boolean;
  guestQuota?: GuestQuotaStatus;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onTogglePin: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
  onOpenBilling: () => void;
  onRequireSignIn: (reason?: string) => void;
  onSignOut: () => Promise<void>;
  mobileOpen: boolean;
  desktopOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  threads,
  activeThreadId,
  wraps,
  profile,
  isSignedIn,
  guestQuota,
  onSelectThread,
  onNewThread,
  onTogglePin,
  onDeleteThread,
  onOpenBilling,
  onRequireSignIn,
  onSignOut,
  mobileOpen,
  desktopOpen,
  onCloseMobile,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const filtered = filterThreads(threads, search);
  const drawerX = useMotionValue(0);
  const touchSwipeRef = useRef<{ x: number; y: number; startedAt: number; locking: 'none' | 'x' | 'y' } | null>(null);

  useEffect(() => {
    if (mobileOpen) {
      drawerX.set(0);
    }
  }, [mobileOpen, drawerX]);

  const getWrap = (wrapId: string) =>
    wraps.find((w) => w.id === wrapId) ?? wraps[0];

  const activePlan = getPlanById(profile?.planId ?? 'starter');
  const usage = getUsageStatus(
    profile?.messagesUsed ?? 0,
    profile?.messageQuota ?? activePlan.messageQuota,
  );

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#F8F6FC] dark:bg-[#110E1B] lg:bg-white/55 lg:dark:bg-[#110E1B]/58 lg:backdrop-blur-2xl lg:backdrop-saturate-150 border-r border-black/[0.06] lg:border-white/65 dark:border-white/[0.08]">
      <div className="p-4 space-y-3 border-b border-black/[0.05] dark:border-white/[0.07]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <VesperChatsMark className="w-6 h-6 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight truncate">
              Chats
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onNewThread();
                onCloseMobile();
              }}
              aria-label="Start new chat thread"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-medium ios-plum-button text-white transition-all active:scale-[0.97] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close threads drawer"
              className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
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
      </div>

      <div className="flex-1 overflow-y-auto vesper-scroll p-2.5 space-y-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
              No matching conversations
            </p>
          </div>
        ) : (
          filtered.map((thread) => {
            const active = thread.id === activeThreadId;
            const wrap = getWrap(thread.wrapId);
            return (
              <div
                key={thread.id}
                className={`group relative flex items-center gap-1 rounded-2xl transition-all ${active
                  ? 'bg-white/85 dark:bg-white/[0.09] shadow-[0_2px_12px_rgba(36,18,82,0.06),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.1)] border border-white/80 dark:border-white/10'
                  : 'border border-transparent hover:bg-white/45 dark:hover:bg-white/[0.04]'
                  }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectThread(thread.id);
                    onCloseMobile();
                  }}
                  className="flex-1 min-w-0 flex items-start gap-2.5 px-3 py-2.5 min-h-[48px] text-left rounded-2xl focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
                >
                  <span
                    className={`relative mt-0.5 w-8 h-8 rounded-[12px] flex items-center justify-center shrink-0 transition-transform group-hover:scale-[1.03] ${active
                      ? 'ios-plum-button text-white shadow-[0_4px_12px_rgba(109,40,217,0.28)]'
                      : 'bg-gradient-to-br from-white/90 to-[#F3EFFC]/80 dark:from-white/[0.09] dark:to-white/[0.03] text-[#6D28D9] dark:text-[#A78BFA] border border-white/80 dark:border-white/[0.1] shadow-[0_1px_4px_rgba(36,18,82,0.05)]'
                      }`}
                  >
                    <WrapIcon name={wrap.iconName} active={active} variant="whiteBg" className="w-4 h-4" />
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
                    <span className="block text-[11px] text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5 tabular-nums">
                      {wrap.name} · {thread.messages.length} msg
                    </span>
                  </span>
                </button>

                <div className="flex lg:hidden lg:group-hover:flex lg:group-focus-within:flex items-center pr-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTogglePin(thread.id)}
                    aria-label={
                      thread.pinned
                        ? `Unpin thread ${thread.title}`
                        : `Pin thread ${thread.title}`
                    }
                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors ${thread.pinned
                      ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                      : 'text-[#645E78] dark:text-[#9E97B5] hover:text-[#14111E] dark:hover:text-white'
                      }`}
                  >
                    <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    aria-label={`Delete thread ${thread.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#645E78] dark:text-[#9E97B5] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Account & Plan Footer */}
      <div className="p-3 border-t border-black/[0.05] dark:border-white/[0.07]">
        {isSignedIn && profile ? (
          <div className="p-3 rounded-2xl bg-white/70 dark:bg-white/[0.05] border border-white/80 dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {profile.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/80 dark:border-white/15"
                />
              ) : (
                <div className="w-8 h-8 rounded-full ios-plum-button text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {profile.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate">
                  {profile.displayName}
                </p>
                <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] truncate tabular-nums">
                  {activePlan.name} · {profile.messagesUsed}/{profile.messageQuota}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:text-[#14111E] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${usage.state === 'limit'
                  ? 'bg-rose-500'
                  : usage.state === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-[#6D28D9] dark:bg-[#A78BFA]'
                  }`}
                style={{ width: `${usage.percent}%` }}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                onOpenBilling();
                onCloseMobile();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-xl text-[11px] font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE] hover:bg-[#6D28D9]/16 dark:hover:bg-[#8B5CF6]/28 transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{activePlan.id === 'starter' ? 'Upgrade Plan' : 'Manage Billing'}</span>
            </button>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-white/70 dark:bg-white/[0.05] border border-white/80 dark:border-white/[0.08] space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                Incognito Chat (Text Only)
              </p>
              <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                {guestQuota
                  ? `${guestQuota.remaining}/${guestQuota.limit} free messages left (24h)`
                  : '10 free text messages / 24h'}
              </p>
            </div>
            {guestQuota && (
              <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    guestQuota.remaining === 0
                      ? 'bg-rose-500'
                      : guestQuota.remaining <= 2
                        ? 'bg-amber-500'
                        : 'bg-[#6D28D9] dark:bg-[#A78BFA]'
                  }`}
                  style={{ width: `${Math.min(100, (guestQuota.used / guestQuota.limit) * 100)}%` }}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onRequireSignIn('Sign in with Google for 50 free messages/mo, image uploads, and cloud sync.');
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
        className={`hidden lg:block shrink-0 h-full overflow-hidden transition-[width,opacity] duration-200 ease-out ${
          desktopOpen ? 'w-[280px] opacity-100' : 'w-0 opacity-0 pointer-events-none'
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
              className="fixed inset-0 bg-[#14111E]/45"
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
    </>
  );
}
