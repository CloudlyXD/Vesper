import { lazy, Suspense, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Plus } from 'lucide-react';
import { SidebarSlideIcon } from './WrapIcon';
// Load button resets before the lazy glass renderer paints its first frame.
import './GlassSurface.css';

const GlassSurface = lazy(() => import('./GlassSurface.jsx'));

const lightGlass = {
  className: 'header-frost',
  borderRadius: 118, distortionScale: -230, displace: 4.1, backgroundOpacity: 0.05,
  borderWidth: 0.12, brightness: 44, opacity: 0.47, blur: 12,
  redOffset: 20, blueOffset: -20, refraction: false,
};
const darkGlass = { borderRadius: 19, displace: 0.5, backgroundOpacity: 0.52, distortionScale: -180 };

function FloatingControl({ children, lightMode }: { children: ReactNode; lightMode: boolean }) {
  return (
    <div className="relative pointer-events-auto shrink-0 rounded-full text-[#241c38] dark:text-[#f7f5ff]">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-full">
        <Suspense fallback={<div className="size-full rounded-full bg-violet-950/15 dark:bg-black/60 backdrop-blur-md" />}>
          <GlassSurface width="100%" height="100%" {...(lightMode ? lightGlass : darkGlass)} />
        </Suspense>
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

type Props = {
  lightMode: boolean;
  bell: ReactNode;
  sidebarOpen: boolean;
  onSidebar?: () => void;
  onNew: () => void;
  showNewChat: boolean;
  back: { label: string; action: () => void } | null;
};

const button = 'flex h-[38px] items-center justify-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors enabled:hover:bg-violet-950/10 dark:enabled:hover:bg-white/10 enabled:active:bg-violet-400/20 focus-visible:outline-2 focus-visible:outline-violet-500';

export function DesktopHeader({ lightMode, bell, sidebarOpen, onSidebar, onNew, showNewChat, back }: Props) {
  const reduced = useReducedMotion();
  return (
    <header className="absolute top-0 inset-x-0 z-30 h-14 pl-[18px] pr-6 flex items-center justify-between pointer-events-none">
      {onSidebar && !sidebarOpen && (
        <FloatingControl lightMode={lightMode}>
          <button type="button" aria-label="Open sidebar" aria-expanded={false}
            title="Open sidebar" className={button + ' w-[38px]'} onClick={onSidebar}>
            <SidebarSlideIcon className="size-5" />
          </button>
        </FloatingControl>
      )}
      <div className={`ml-auto flex items-center [&_button]:rounded-full ${lightMode ? 'desktop-light-actions' : ''}`}>
        <FloatingControl lightMode={lightMode}>{bell}</FloatingControl>
        <AnimatePresence initial={false}>
          {(back || showNewChat) && (
            <motion.div key="action" className="overflow-clip [overflow-clip-margin:6px]"
              initial={{ width: 0, opacity: 0 }} animate={{ width: back ? 170 : 122, opacity: 1 }}
              exit={{ width: 0, opacity: 0, pointerEvents: 'none' }}
              transition={{ duration: reduced ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}>
              <div className="pl-2 w-max">
                <FloatingControl lightMode={lightMode}>
                  <button type="button" className={button + (back ? ' w-[162px]' : ' w-[114px]')} onClick={back?.action ?? onNew}>
                    {back ? <ArrowLeft className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                    {back?.label ?? 'New Chat'}
                  </button>
                </FloatingControl>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
