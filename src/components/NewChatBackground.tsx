import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import NeonGlyphs from './NeonGlyphs.jsx';

const desktopQuery =
  '(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

export default function NewChatBackground({ lightMode }: { lightMode: boolean }) {
  const [enabled, setEnabled] = useState(() => window.matchMedia(desktopQuery).matches);

  useEffect(() => {
    const query = window.matchMedia(desktopQuery);
    const update = () => setEnabled(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.55, ease: 'easeInOut' }}
    >
      <NeonGlyphs
        intro
        cellSize={14}
        depth={16}
        tilt={38}
        density={0.09}
        glow={0.35}
        lightMode={lightMode}
        dpr={1.5}
      />
    </motion.div>
  );
}
