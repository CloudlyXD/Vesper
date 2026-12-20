import { useEffect } from 'react';
import './desktopGlass.css';

const surfaces = '.vesper-header, .vesper-chat-composer';

export function useDesktopGlass() {
  useEffect(() => {
    const media = window.matchMedia(
      '(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );

    function reflect(event: PointerEvent) {
      if (!media.matches || document.documentElement.classList.contains('dark')) return;
      if (!(event.target instanceof Element)) return;
      const surface = event.target.closest<HTMLElement>(surfaces);
      if (!surface) return;
      const { left, top } = surface.getBoundingClientRect();
      surface.style.setProperty('--glint', `${event.clientX - left}px ${event.clientY - top}px`);
    }

    document.addEventListener('pointermove', reflect, { passive: true });
    return () => document.removeEventListener('pointermove', reflect);
  }, []);
}
