import { motion } from 'motion/react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface IosSegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel: string;
  size?: 'sm' | 'md';
}

export function IosSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'md',
}: IosSegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center p-1 rounded-2xl bg-[#E7E2F4]/65 dark:bg-white/[0.06] backdrop-blur-xl border border-white/60 dark:border-white/[0.08] shadow-[inset_0_1px_2px_rgba(31,18,64,0.05)]"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`relative z-10 whitespace-nowrap shrink-0 rounded-xl font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] ${
              size === 'sm' ? 'px-3.5 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2 text-xs sm:text-sm min-h-[40px]'
            } ${
              active
                ? 'text-[#14111E] dark:text-[#F4F2FA]'
                : 'text-[#5E5773] dark:text-[#A39CB9] hover:text-[#14111E] dark:hover:text-[#F4F2FA]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute inset-0 -z-10 rounded-xl bg-white/95 dark:bg-[#2A2342]/95 shadow-[0_2px_10px_rgba(31,18,64,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.12)] border border-white/80 dark:border-white/10"
              />
            )}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
