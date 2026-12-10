import type { Transition, Variants } from 'motion/react';

/**
 * Custom expo-out curve for crisp, responsive entrances (no linear/default ease-in-out).
 */
export const VESPER_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Subtle overshoot curve for playful tactile pops (send button, badges, copied state).
 */
export const VESPER_POP_EASE = [0.34, 1.56, 0.64, 1] as const;

/**
 * Snappy spring for layout transitions, pill slides, and card settles (~260ms feel).
 */
export const VESPER_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 32,
  mass: 0.78,
};

/**
 * Playful spring-back for buttons, toggles, and interactive icons.
 */
export const VESPER_BOUNCE_SPRING: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 24,
  mass: 0.7,
};

/**
 * Standard 260ms entrance transition using custom VESPER_EASE.
 */
export const VESPER_ENTER_TRANSITION: Transition = {
  duration: 0.28,
  ease: VESPER_EASE,
};

/**
 * Reusable spring hover/tap props for tactile buttons.
 */
export const buttonSpring = {
  whileHover: { scale: 1.03 },
  whileTap: { scale: 0.94 },
  transition: VESPER_BOUNCE_SPRING,
} as const;

/**
 * Subtle spring tap for larger rows/list items without jarring horizontal scale.
 */
export const rowTapSpring = {
  whileHover: { x: 2 },
  whileTap: { scale: 0.985 },
  transition: VESPER_SPRING,
} as const;

/**
 * Container variant that staggers child entrances cleanly within 200-400ms total window.
 */
export const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

/**
 * Fade + slide-up variant for staggered list items & cards.
 */
export const fadeSlideItem: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.28,
      ease: VESPER_EASE,
    },
  },
};

/**
 * Scroll-triggered fade+slide props using whileInView (fires once to prevent scroll jitter).
 */
export const scrollReveal = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: 0.32, ease: VESPER_EASE },
} as const;
