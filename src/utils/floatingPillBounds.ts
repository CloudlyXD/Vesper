import { useEffect, type RefObject } from 'react';
import { useMotionValue } from 'motion/react';

/**
 * Tracks a card's scroll container horizontal bounds (left + width) as MotionValues
 * so fixed portal pills stay centered over the chat content even when the PC sidebar opens/closes.
 */
export function useContainerHorizontalBounds(anchorRef: RefObject<HTMLElement | null>) {
  const pillLeft = useMotionValue(12);
  const pillWidth = useMotionValue(
    typeof window !== 'undefined' ? Math.max(0, window.innerWidth - 24) : 320,
  );

  useEffect(() => {
    const scrollEl = anchorRef.current?.closest('.overflow-y-auto') as HTMLElement | null;

    const syncBounds = () => {
      if (!scrollEl) {
        pillLeft.set(12);
        pillWidth.set(Math.max(0, window.innerWidth - 24));
        return;
      }
      const rect = scrollEl.getBoundingClientRect();
      const pad = 12;
      pillLeft.set(Math.round(rect.left + pad));
      pillWidth.set(Math.max(0, Math.round(rect.width - pad * 2)));
    };

    syncBounds();

    const ro =
      typeof ResizeObserver !== 'undefined' && scrollEl
        ? new ResizeObserver(syncBounds)
        : null;
    if (ro && scrollEl) ro.observe(scrollEl);
    window.addEventListener('resize', syncBounds, { passive: true });

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncBounds);
    };
  }, [anchorRef, pillLeft, pillWidth]);

  return { pillLeft, pillWidth };
}
