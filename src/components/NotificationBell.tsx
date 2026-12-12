import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { Bell, CheckCheck, ChevronDown, Compass, Gift, Layers, Trash2, Zap } from 'lucide-react';
import type { VesperNotification } from '../types';
import { VESPER_BOUNCE_SPRING, VESPER_EASE, VESPER_SPRING } from '../utils/motion';

interface NotificationBellProps {
  notifications: VesperNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismiss: (id: string) => void;
}

function formatSmartTime(ts: number, nowMs: number): string {
  const diffMs = Math.max(0, nowMs - ts);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;

  const date = new Date(ts);
  const now = new Date(nowMs);
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) return timeStr;

  const dayStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dayStr} · ${timeStr}`;
}

function CategoryIcon({ category }: { category: VesperNotification['category'] }) {
  if (category === 'reward') return <Gift className="w-3.5 h-3.5" aria-hidden="true" />;
  if (category === 'early_access') return <Compass className="w-3.5 h-3.5" aria-hidden="true" />;
  if (category === 'feature') return <Zap className="w-3.5 h-3.5" aria-hidden="true" />;
  return <Layers className="w-3.5 h-3.5" aria-hidden="true" />;
}

function NotificationRow({
  item,
  nowMs,
  isExpanded,
  onToggle,
  onDismiss,
}: {
  item: VesperNotification;
  nowMs: number;
  isExpanded: boolean;
  onToggle: () => void;
  onDismiss: () => void;
}) {
  const x = useMotionValue(0);
  const backdropOpacity = useTransform(x, [-110, -24, 0, 24, 110], [1, 0.35, 0, 0.35, 1]);
  const leftIconScale = useTransform(x, [0, 32, 95], [0.6, 0.92, 1.12]);
  const rightIconScale = useTransform(x, [-95, -32, 0], [1.12, 0.92, 0.6]);
  const contentOpacity = useTransform(x, [-160, -70, 0, 70, 160], [0.35, 0.9, 1, 0.9, 0.35]);
  const didDragRef = useRef(false);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{
        opacity: 0,
        height: 0,
        transition: { duration: 0.2, ease: VESPER_EASE },
      }}
      className="relative overflow-hidden"
    >
      {/* Crimson dismiss track revealed only while sliding sideways */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: backdropOpacity }}
        className="pointer-events-none absolute inset-0 flex items-center justify-between px-5 bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400"
      >
        <motion.span
          style={{ scale: leftIconScale }}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove</span>
        </motion.span>
        <motion.span
          style={{ scale: rightIconScale }}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold"
        >
          <span>Remove</span>
          <Trash2 className="w-3.5 h-3.5" />
        </motion.span>
      </motion.div>

      <motion.div
        style={{ x, opacity: contentOpacity }}
        drag="x"
        dragDirectionLock
        dragSnapToOrigin
        dragElastic={0.62}
        onDragStart={() => {
          didDragRef.current = true;
        }}
        onDragEnd={(_event, info: PanInfo) => {
          const swipedFar = Math.abs(info.offset.x) > 84 || Math.abs(info.velocity.x) > 420;
          if (swipedFar) {
            onDismiss();
          }
          window.setTimeout(() => {
            didDragRef.current = false;
          }, 80);
        }}
        className={`relative touch-pan-y select-none cursor-grab active:cursor-grabbing transition-colors ${
          !item.read
            ? 'bg-[#6D28D9]/[0.045] dark:bg-[#8B5CF6]/[0.08]'
            : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (didDragRef.current) return;
            onToggle();
          }}
          aria-expanded={isExpanded}
          className="w-full flex items-start gap-3 px-4 py-3 text-left"
        >
          <span
            className={`relative mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              item.category === 'reward'
                ? 'ios-plum-button text-white'
                : item.category === 'early_access'
                  ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/18 dark:text-amber-300'
                  : 'bg-black/[0.05] dark:bg-white/[0.08] text-[#6D28D9] dark:text-[#C4B5FD]'
            }`}
          >
            <CategoryIcon category={item.category} />
            {!item.read && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#181426]"
              />
            )}
          </span>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate">
                {item.title}
              </p>
              <span className="text-[10px] font-medium text-[#645E78] dark:text-[#9E97B5] whitespace-nowrap shrink-0 tabular-nums">
                {formatSmartTime(item.createdAt, nowMs)}
              </span>
            </div>
            <p className="text-xs text-[#4A4361] dark:text-[#C5BEDB] line-clamp-2 leading-snug">
              {item.preview}
            </p>
          </div>

          <motion.span
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={VESPER_SPRING}
            className="mt-1 text-[#645E78] dark:text-[#9E97B5] shrink-0"
          >
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.span>
        </button>

        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              key="notif-detail"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: VESPER_EASE }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-3.5 pl-[60px] space-y-2">
                <p className="text-xs text-[#4A4361] dark:text-[#B9B2CE] leading-relaxed">
                  {item.detail}
                </p>
                {item.badge && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE]">
                    {item.badge}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

export function NotificationBell({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDismiss,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [anchor, setAnchor] = useState<{ top: number; right: number }>({ top: 64, right: 12 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useLayoutEffect(() => {
    if (!open) return;
    const updateAnchor = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const headerRect = containerRef.current?.closest('header')?.getBoundingClientRect();
      const headerBottom = headerRect ? headerRect.bottom : rect.bottom;
      setAnchor({
        top: Math.round(headerBottom + 10),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    };
    updateAnchor();
    window.addEventListener('resize', updateAnchor);
    return () => window.removeEventListener('resize', updateAnchor);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => setNowMs(Date.now()), 30000);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        transition={VESPER_BOUNCE_SPRING}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        aria-expanded={open}
        className={`relative min-h-[32px] min-w-[32px] md:min-h-[38px] md:min-w-[38px] flex items-center justify-center rounded-lg md:rounded-xl transition-colors ${
          open
            ? unreadCount > 0
              ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400'
              : 'bg-black/[0.08] dark:bg-white/[0.14] text-[#14111E] dark:text-white'
            : unreadCount > 0
              ? 'bg-rose-500/10 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/16'
              : 'text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
        }`}
      >
        <Bell className="w-4 h-4 md:w-[18px] md:h-[18px]" aria-hidden="true" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center px-1 rounded-full bg-rose-500 text-[9px] font-bold text-white ring-2 ring-[#F4F2FA] dark:ring-[#120F1D] tabular-nums shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </motion.button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <>
                <motion.div
                  key="notifications-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: VESPER_EASE }}
                  onClick={() => setOpen(false)}
                  aria-hidden="true"
                  className="fixed inset-0 z-[65] bg-black/20 dark:bg-black/35"
                />
                <motion.div
                  ref={popoverRef}
                key="notifications-popover"
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={VESPER_BOUNCE_SPRING}
                style={{
                  top: `${anchor.top}px`,
                  ['--notif-right' as string]: `${anchor.right}px`,
                }}
                className="fixed inset-x-3 md:inset-x-auto md:right-[var(--notif-right)] md:w-[376px] rounded-[24px] ios-glass-composer border shadow-2xl overflow-hidden z-[70] origin-top-right"
              >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight">
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/14 text-rose-600 dark:bg-rose-400/18 dark:text-rose-300 tabular-nums">
                    {unreadCount} new
                  </span>
                )}
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#6D28D9] dark:text-[#C4B5FD] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            {/* Expandable List */}
            <div className="max-h-[62vh] md:max-h-[420px] overflow-y-auto vesper-scroll divide-y divide-black/[0.05] dark:divide-white/[0.07]">
              {notifications.length === 0 ? (
                <div className="px-4 py-10 text-center space-y-1">
                  <p className="text-xs font-medium text-[#14111E] dark:text-[#F4F2FA]">
                    You’re all caught up
                  </p>
                  <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5]">
                    Perks, early access unlocks, and updates appear here.
                  </p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {notifications.map((item) => (
                    <NotificationRow
                      key={item.id}
                      item={item}
                      nowMs={nowMs}
                      isExpanded={expandedId === item.id}
                      onToggle={() => {
                        setExpandedId((prev) => (prev === item.id ? null : item.id));
                        if (!item.read) onMarkRead(item.id);
                      }}
                      onDismiss={() => {
                        if (expandedId === item.id) setExpandedId(null);
                        onDismiss(item.id);
                      }}
                    />
                  ))}
                </AnimatePresence>
              )}
            </div>
          </motion.div>
              </>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
