import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import type { WebSearchInfo } from '../types';
import { VESPER_EASE, VESPER_SPRING } from '../utils/motion';
import { useContainerHorizontalBounds } from '../utils/floatingPillBounds';

interface SearchProgressBlockProps {
  webSearch: WebSearchInfo;
}

export function SearchProgressBlock({ webSearch }: SearchProgressBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const [pillVisible, setPillVisible] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLButtonElement | null>(null);
  const pushY = useMotionValue(0);
  const { pillLeft, pillWidth } = useContainerHorizontalBounds(cardRef);

  const isSearching = webSearch.status === 'searching';
  const latestQuery = webSearch.queries[webSearch.queries.length - 1] ?? '';
  const sourceCount = webSearch.sources.length;
  const queryCount = webSearch.queries.length;

  const summaryLabel = isSearching
    ? latestQuery
      ? `Searching “${latestQuery}”…`
      : 'Searching the web…'
    : sourceCount > 0
      ? `Explored ${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}`
      : `Searched ${queryCount} ${queryCount === 1 ? 'query' : 'queries'}`;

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

      const pushOffset = Math.min(0, cardRect.bottom - (pillBaseTop + pillHeight + edgeGap));
      pushY.set(Math.round(pushOffset));

      // Keep pill mounted well past header so pushY rides cleanly 1:1 with the card's bottom edge
      const shouldShow =
        slotRect.top < headerBottom - 40 && cardRect.bottom > headerBottom - 48;
      setPillVisible((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    checkVisibility();
    scrollContainer.addEventListener('scroll', checkVisibility, { passive: true });
    window.addEventListener('resize', checkVisibility, { passive: true });

    return () => {
      scrollContainer.removeEventListener('scroll', checkVisibility);
      window.removeEventListener('resize', checkVisibility);
    };
  }, [expanded, sourceCount, queryCount, pushY]);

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
    <div ref={cardRef} className="mb-1">
      <button
        ref={slotRef}
        type="button"
        onClick={handleToggleExpand}
        aria-expanded={expanded}
        className="w-full flex items-center justify-center gap-2 px-4 py-1.5 rounded-[18px] text-xs font-medium ios-glass-card border border-black/[0.06] dark:border-white/[0.09] ![box-shadow:0_2px_10px_rgba(24,12,60,0.04)] dark:![box-shadow:0_4px_14px_rgba(0,0,0,0.28)] text-[#4A4361] dark:text-[#C5BEDB] hover:text-[#14111E] dark:hover:text-[#F4F2FA] transition-colors"
      >
        {isSearching && (
          <span className="w-2 h-2 rounded-full bg-[#6D28D9] dark:bg-[#A78BFA] animate-pulse shrink-0" />
        )}
        <span className="truncate">{summaryLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
            expanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: VESPER_EASE }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-2xl ios-glass-card p-3 space-y-2.5 text-xs">
              {webSearch.queries.length > 0 && (
                <div className="space-y-1.5 text-center">
                  <p className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5]">
                    Searched
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {webSearch.queries.map((q, idx) => (
                      <span
                        key={`${q}-${idx}`}
                        className="inline-flex items-center px-2.5 py-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[#14111E] dark:text-[#F4F2FA] font-medium"
                      >
                        <span>{q}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {webSearch.sources.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5] text-center">
                    Explored
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {webSearch.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/60 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] hover:bg-white dark:hover:bg-white/[0.08] transition-colors min-w-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(src.domain)}&sz=32`}
                            alt=""
                            className="w-3.5 h-3.5 rounded-sm shrink-0"
                            loading="lazy"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] truncate">
                              {src.title || src.domain}
                            </p>
                            <p className="text-[10px] text-[#645E78] dark:text-[#9E97B5] truncate">
                              {src.domain}
                            </p>
                          </div>
                        </div>
                        <ExternalLink className="w-3 h-3 text-[#645E78] dark:text-[#9E97B5] shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
                y: pillVisible ? 0 : -14,
                scale: pillVisible ? 1 : 0.97,
              }}
              transition={{ duration: 0.24, ease: VESPER_EASE }}
              style={{ pointerEvents: pillVisible ? 'auto' : 'none' }}
              className="relative overflow-hidden max-w-[min(calc(100vw-1.5rem),540px)] flex items-center gap-2.5 pl-4 pr-3 py-2 rounded-full ios-glass-composer ![box-shadow:0_10px_28px_rgba(20,17,30,0.14)] dark:![box-shadow:0_12px_34px_rgba(0,0,0,0.52)]"
              title="Minimize explored sources"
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
              {isSearching && (
                <span className="relative z-10 w-2 h-2 rounded-full bg-[#6D28D9] dark:bg-[#A78BFA] animate-pulse shrink-0" />
              )}
              <span className="relative z-10 text-[13px] font-medium text-[#14111E] dark:text-[#F4F2FA] truncate">
                {summaryLabel}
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
