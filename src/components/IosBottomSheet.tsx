import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { ArrowLeft } from 'lucide-react';

interface IosBottomSheetProps {
  open: boolean;
  onClose: () => void;
  onBack?: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function IosBottomSheet({
  open,
  onClose,
  onBack,
  title,
  subtitle,
  children,
}: IosBottomSheetProps) {
  const dragControls = useDragControls();
  const y = useMotionValue(0);
  const backdropOpacity = useTransform(y, [0, 260], [1, 0.25]);
  const contentMeasureRef = useRef<HTMLDivElement | null>(null);
  const [contentHeight, setContentHeight] = useState<number | 'auto'>('auto');
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : true,
  );

  useEffect(() => {
    if (!open) {
      setContentHeight('auto');
      return;
    }
    const el = contentMeasureRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (el.offsetHeight > 0) {
        setContentHeight(el.offsetHeight);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    y.set(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, y]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 420) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            className="fixed inset-0 will-change-[opacity]"
          >
            <motion.div
              style={{ opacity: backdropOpacity }}
              className="w-full h-full bg-[#14111E]/40 dark:bg-black/60 md:bg-[#14111E]/32 md:backdrop-blur-sm"
            />
          </motion.div>

          <motion.div
            initial={isMobile ? { y: '100%', opacity: 1 } : { y: 20, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={isMobile ? { y: '100%', opacity: 1 } : { y: 14, opacity: 0, scale: 0.98 }}
            transition={{ type: 'tween', duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            style={{ y }}
            drag={isMobile ? 'y' : false}
            dragControls={dragControls}
            dragListener={false}
            dragDirectionLock
            dragMomentum={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.7 }}
            onDragEnd={handleDragEnd}
            className="relative z-10 w-full md:max-w-lg max-h-[88vh] flex flex-col rounded-t-[28px] md:rounded-[28px] ios-glass-composer border-t md:border shadow-2xl overflow-hidden will-change-transform"
          >
            {/* Draggable iOS Grab Handle + Header (phone-only drag) */}
            <div
              onPointerDown={(e) => {
                if (!isMobile) return;
                if ((e.target as HTMLElement).closest('button')) return;
                dragControls.start(e);
              }}
              className="touch-none md:touch-auto select-none cursor-grab active:cursor-grabbing md:cursor-default"
            >
              <div className="pt-3 pb-1.5 flex justify-center md:hidden" aria-hidden="true">
                <div className="w-10 h-1.5 rounded-full bg-[#14111E]/22 dark:bg-white/30" />
              </div>

              <div className="flex items-center justify-between gap-3 px-5 pt-2 md:pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    aria-label="Back"
                    className="w-9 h-9 -ml-1.5 flex items-center justify-center rounded-full text-[#14111E] dark:text-[#F4F2FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-4.5 h-4.5" aria-hidden="true" />
                  </button>
                )}
                <div className={`min-w-0 ${onBack ? 'flex-1 text-center' : ''}`}>
                  <h2 className="text-base sm:text-lg font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs sm:text-sm text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                      {subtitle}
                    </p>
                  )}
                </div>
                {onBack && <span className="w-9 shrink-0" aria-hidden="true" />}
              </div>
            </div>

            <motion.div
              animate={{ height: contentHeight }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-y-auto vesper-scroll max-h-[calc(88vh-84px)]"
            >
              <div
                ref={contentMeasureRef}
                className="px-5 pt-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] md:pb-6"
              >
                {children}
              </div>
            </motion.div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
