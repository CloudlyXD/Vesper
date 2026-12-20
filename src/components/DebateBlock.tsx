import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import type { DebateStance, DebateState, DebaterId } from '../types';
import { VESPER_BOUNCE_SPRING, VESPER_EASE, VESPER_SPRING } from '../utils/motion';
import { useContainerHorizontalBounds } from '../utils/floatingPillBounds';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DebateBlockProps {
  debate: DebateState;
  hasAnswer?: boolean;
  onRedo?: () => void;
  onProgress?: () => void;
}

const DEBATER_META: Record<
  DebaterId,
  { name: string; role: string; badgeClass: string; accentClass: string }
> = {
  veloris: {
    name: 'Veloris 1.0',
    role: 'Fast Take',
    badgeClass: 'bg-violet-500/14 text-violet-700 dark:bg-violet-400/18 dark:text-violet-300',
    accentClass: 'border-l-violet-500/60',
  },
  drazen: {
    name: 'Claude Opus 5.5',
    role: 'Skeptic',
    badgeClass: 'bg-rose-500/14 text-rose-700 dark:bg-rose-400/18 dark:text-rose-300',
    accentClass: 'border-l-rose-500/60',
  },
  nyxara: {
    name: 'GPT-5.2',
    role: 'Wildcard',
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300',
    accentClass: 'border-l-amber-500/60',
  },
  torvek: {
    name: 'Gemini 4 Carbon',
    role: 'Fact-Check',
    badgeClass: 'bg-emerald-500/14 text-emerald-700 dark:bg-emerald-400/18 dark:text-emerald-300',
    accentClass: 'border-l-emerald-500/60',
  },
};

function formatStanceLabel(stance: DebateStance, targetId?: DebaterId): string {
  const targetName = targetId ? DEBATER_META[targetId].name : undefined;
  switch (stance) {
    case 'attack':
      return targetName ? `Challenging ${targetName}` : 'Challenging';
    case 'defend':
      return targetName ? `Defending vs ${targetName}` : 'Defending';
    case 'concede':
      return targetName ? `Conceded to ${targetName}` : 'Conceded';
    case 'pivot':
      return 'New Angle';
    default:
      return 'Opening';
  }
}

function getStancePillClass(stance: DebateStance): string {
  switch (stance) {
    case 'attack':
      return 'bg-rose-500/12 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300';
    case 'defend':
      return 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300';
    case 'concede':
      return 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300';
    case 'pivot':
      return 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300';
    default:
      return 'bg-black/[0.05] dark:bg-white/[0.08] text-[#645E78] dark:text-[#A39CB9]';
  }
}

export function DebateBlock({ debate, hasAnswer = false, onRedo, onProgress }: DebateBlockProps) {
  const [expanded, setExpanded] = useState(true);
  const [pillVisible, setPillVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const pushY = useMotionValue(0);
  const { pillLeft, pillWidth } = useContainerHorizontalBounds(cardRef);

  const isLive =
    debate.phase === 'preparing' ||
    debate.phase === 'debating' ||
    debate.phase === 'synthesizing';

  const activeMeta = debate.activeDebaterId ? DEBATER_META[debate.activeDebaterId] : null;
  const lastTurnContentLen = debate.turns[debate.turns.length - 1]?.content.length ?? 0;

  useEffect(() => {
    if (!expanded || !isLive) return;
    const raf = window.requestAnimationFrame(() => {
      onProgress?.();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [expanded, isLive, debate.turns.length, lastTurnContentLen, debate.phase, onProgress]);

  // Show floating pill only once the card's own header has scrolled behind the app header
  useEffect(() => {
    if (!expanded) {
      setPillVisible(false);
      return;
    }

    const scrollContainer = cardRef.current?.closest('.overflow-y-auto') ?? window;

    const checkVisibility = () => {
      const cardEl = cardRef.current;
      const slotEl = slotRef.current;
      if (!cardEl || !slotEl) return;

      const cardRect = cardEl.getBoundingClientRect();
      const slotRect = slotEl.getBoundingClientRect();
      const headerBottom = window.innerWidth < 768 ? 54 : 56;
      const pillBaseTop = window.innerWidth < 768 ? 62 : 64;
      const pillHeight = 42;
      const edgeGap = 10;

      // Round to whole pixels to kill subpixel shimmer during 1:1 push-up
      const pushOffset = Math.min(0, cardRect.bottom - (pillBaseTop + pillHeight + edgeGap));
      pushY.set(Math.round(pushOffset));

      // Keep pill mounted well past header so pushY rides cleanly 1:1 with zero speed-up jump
      const shouldShow =
        slotRect.top < headerBottom - 36 && cardRect.bottom > headerBottom - 48;
      setPillVisible((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    checkVisibility();
    scrollContainer.addEventListener('scroll', checkVisibility, { passive: true });
    window.addEventListener('resize', checkVisibility, { passive: true });

    return () => {
      scrollContainer.removeEventListener('scroll', checkVisibility);
      window.removeEventListener('resize', checkVisibility);
    };
  }, [expanded, debate.turns.length, debate.phase]);

  const handleToggleExpand = () => {
    const el = cardRef.current;
    const scrollParent = el?.closest('.overflow-y-auto') as HTMLElement | null;
    const nextExpanded = !expanded;

    if (!nextExpanded && el && scrollParent) {
      const stickyTop = window.innerWidth < 768 ? 72 : 76;
      const rect = el.getBoundingClientRect();
      if (rect.top < stickyTop) {
        const startScroll = scrollParent.scrollTop;
        const targetScroll = Math.max(0, startScroll + (rect.top - stickyTop));
        animate(startScroll, targetScroll, {
          duration: 0.3,
          ease: VESPER_EASE,
          onUpdate: (v) => {
            scrollParent.scrollTop = v;
          },
        });
      }
    }

    setExpanded(nextExpanded);
  };

  return (
    <div
      ref={cardRef}
      className="mb-3 rounded-[22px] ios-glass-card border border-black/[0.08] dark:border-white/[0.1] overflow-hidden ![box-shadow:0_8px_28px_rgba(20,17,30,0.10)] dark:![box-shadow:0_10px_32px_rgba(0,0,0,0.45)]"
    >
      {/* Inline Glued Header — stays naturally glued to card and scrolls behind app header */}
      <div
        ref={slotRef}
        className="flex items-center justify-between gap-2 px-3.5 py-2"
      >
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={expanded}
          className="flex items-center gap-2 min-w-0 flex-1 text-left"
        >
          {isLive && (
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
          )}

          <span className="text-[13px] font-medium tracking-tight text-[#14111E] dark:text-[#F4F2FA] truncate">
            {debate.statusText || 'Debate Mode'}
          </span>

          {activeMeta && isLive && (
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${activeMeta.badgeClass}`}
            >
              {activeMeta.role}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {(debate.phase === 'error' || (debate.phase === 'done' && !hasAnswer)) && onRedo && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              transition={VESPER_BOUNCE_SPRING}
              onClick={onRedo}
              title="Rerun debate fresh"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[#645E78] dark:text-[#A39CB9] hover:text-[#14111E] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Redo</span>
            </motion.button>
          )}

          <button
            type="button"
            onClick={handleToggleExpand}
            aria-label={expanded ? 'Minimize debate' : 'Maximize debate'}
            className="w-6 h-6 rounded-lg flex items-center justify-center text-[#645E78] dark:text-[#A39CB9] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
          >
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={{ duration: 0.22, ease: VESPER_EASE }}
            >
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.span>
          </button>
        </div>
      </div>

      {/* Maximized Live Debate Feed */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="debate-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: VESPER_EASE }}
            className="overflow-hidden border-t border-black/[0.06] dark:border-white/[0.07]"
          >
            <div className="px-3.5 py-2.5 space-y-2">
              {debate.phase === 'preparing' && debate.turns.length === 0 && (
                <div className="py-1.5 flex items-center gap-2 text-xs text-[#645E78] dark:text-[#9E97B5]">
                  <span className="w-2 h-2 rounded-full bg-[#6D28D9] animate-pulse" />
                  <span>Veloris 1.0, Claude Opus 5.5, GPT-5.2 and Gemini 4 Carbon are getting ready...</span>
                </div>
              )}

              {debate.turns.map((turn) => {
                const meta = DEBATER_META[turn.debaterId];
                return (
                  <motion.div
                    key={turn.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: VESPER_EASE }}
                    className={`rounded-xl px-3 py-2 bg-white/55 dark:bg-white/[0.035] border border-black/[0.05] dark:border-white/[0.06] border-l-2 ${meta.accentClass} space-y-1`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[12.5px] font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                          {meta.name}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium ${getStancePillClass(
                            turn.stance,
                          )}`}
                        >
                          {formatStanceLabel(turn.stance, turn.targetId)}
                        </span>
                      </div>

                      <span className="text-[10px] font-mono text-[#645E78]/75 dark:text-[#9E97B5]/75 shrink-0">
                        R{turn.round}
                      </span>
                    </div>

                    {turn.status === 'thinking' ? (
                      <div className="space-y-1.5 py-1 animate-pulse">
                        <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5]">
                          {meta.name} is thinking...
                        </p>
                        <div className="h-2.5 w-4/5 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
                        <div className="h-2.5 w-3/5 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
                      </div>
                    ) : turn.status === 'dropped' ? (
                      <p className="text-xs italic text-[#645E78] dark:text-[#9E97B5]">
                        {meta.name} dropped out
                      </p>
                    ) : (
                      <MarkdownRenderer content={turn.content} compact />
                    )}
                  </motion.div>
                );
              })}

              {debate.phase === 'synthesizing' && (
                <div className="pt-1 flex items-center gap-2 text-xs text-[#6D28D9] dark:text-[#C4B5FD]">
                  <span className="w-2 h-2 rounded-full bg-[#6D28D9] dark:bg-[#C4B5FD] animate-pulse" />
                  <span>Wrapping up the debate...</span>
                </div>
              )}

              {debate.error && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{debate.error}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pill slides down from behind header, sticks above card bottom edge, and rides up 1:1 with it */}
      {typeof document !== 'undefined' &&
        createPortal(
          <motion.div
            style={{ y: pushY, left: pillLeft, width: pillWidth }}
            className="pointer-events-none fixed top-[58px] md:top-[64px] flex justify-center z-[15] will-change-transform"
          >
            <motion.button
              type="button"
              onClick={handleToggleExpand}
              initial={false}
              animate={{
                opacity: pillVisible ? 1 : 0,
                y: pillVisible ? 0 : -22,
                scale: pillVisible ? 1 : 0.95,
              }}
              transition={VESPER_SPRING}
              style={{ pointerEvents: pillVisible ? 'auto' : 'none' }}
              className="relative overflow-hidden max-w-[min(calc(100vw-1.5rem),540px)] flex items-center gap-2.5 pl-4 pr-3 py-2 rounded-full ios-glass-composer ![box-shadow:0_10px_28px_rgba(20,17,30,0.14)] dark:![box-shadow:0_12px_34px_rgba(0,0,0,0.52)]"
              title="Minimize debate"
            >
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
              {isLive && (
                <span className="relative z-10 w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
              )}
              <span className="relative z-10 text-[13px] font-medium text-[#14111E] dark:text-[#F4F2FA] truncate">
                {debate.statusText || 'Debate Mode'}
              </span>
              <ChevronDown
                className="relative z-10 w-4 h-4 rotate-180 text-[#645E78] dark:text-[#A39CB9] shrink-0"
                aria-hidden="true"
              />
            </motion.button>
          </motion.div>,
          document.body,
        )}
    </div>
  );
}
