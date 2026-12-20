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

function FloatingControl({ children, lightMode, desktop, bell = false }: { children: ReactNode; lightMode: boolean; desktop: boolean; bell?: boolean }) {
  return (
    <div className="relative pointer-events-auto shrink-0 rounded-full text-[#241c38] dark:text-[#f7f5ff]">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-full">
        {desktop ? (
          <Suspense fallback={<div className="size-full rounded-full bg-violet-950/15 dark:bg-black/60 backdrop-blur-md" />}>
            <GlassSurface width="100%" height="100%" {...(lightMode ? lightGlass : darkGlass)} />
          </Suspense>
        ) : (
          <div className={`ios-glass mobile-header-pill size-full rounded-full border ${bell ? 'mobile-bell' : ''}`} />
        )}
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

type Props = {
  desktop: boolean;
  emptyChat: boolean;
  lightMode: boolean;
  bell: ReactNode;
  sidebarOpen: boolean;
  onSidebar?: () => void;
  onNew: () => void;
  showNewChat: boolean;
  back: { label: string; action: () => void } | null;
};

const button = 'flex h-[38px] items-center justify-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors enabled:hover:bg-violet-950/10 dark:enabled:hover:bg-white/10 enabled:active:bg-violet-400/20 focus-visible:outline-2 focus-visible:outline-violet-500';

export function FloatingHeader({ desktop, emptyChat, lightMode, bell, sidebarOpen, onSidebar, onNew, showNewChat, back }: Props) {
  const reduced = useReducedMotion();
  const surface = { desktop, lightMode };
  const actionWidth = desktop ? (back ? 162 : 114) : (back ? 146 : 104);
  return (
    <header className={`absolute top-0 inset-x-0 z-30 flex items-center justify-between pointer-events-none ${desktop ? 'h-14 pl-[18px] pr-6' : 'h-[60px] px-3.5'}`}>
      {onSidebar && (!desktop || !sidebarOpen) && (
        <FloatingControl {...surface}>
          <button type="button" aria-label="Open sidebar" aria-expanded={sidebarOpen}
            title="Open sidebar" className={button + ' w-[38px]'} onClick={onSidebar}>
            <SidebarSlideIcon className="size-5" />
          </button>
        </FloatingControl>
      )}
      <div className={`ml-auto flex items-center [&_button]:rounded-full [&_button]:min-h-[38px] [&_button]:min-w-[38px] ${desktop && lightMode ? 'desktop-light-actions' : ''}`}>
        <FloatingControl {...surface} bell>{bell}</FloatingControl>
        <AnimatePresence initial={false}>
          {(back || showNewChat) && (
            <motion.div key="action" className={desktop ? 'overflow-clip [overflow-clip-margin:6px]' : 'flex justify-end'}
              initial={{ width: 0, opacity: 0 }} animate={{ width: actionWidth + 8, opacity: 1 }}
              exit={{ width: 0, opacity: 0, pointerEvents: 'none' }}
              transition={{ duration: reduced ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}>
              <div className="pl-2 w-max shrink-0">
                <FloatingControl {...surface}>
                  <button type="button" disabled={!back && emptyChat}
                    style={{ width: actionWidth }}
                    className={`${button} disabled:text-[#847e94] dark:disabled:text-[#888297] disabled:cursor-default ${desktop ? '' : 'text-[13px]'}`}
                    onClick={back?.action ?? onNew}>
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
