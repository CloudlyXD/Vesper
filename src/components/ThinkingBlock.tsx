import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { VESPER_EASE, VESPER_SPRING } from '../utils/motion';
import { MarkdownRenderer } from './MarkdownRenderer';

const SHOW_THOUGHT_DIVIDERS = false;

interface ThinkingBlockProps {
  thoughts?: string;
  thinkingMs?: number;
  isThinking: boolean;
}

function extractThoughtSummary(thoughts: string): string {
  const trimmed = thoughts.trim();
  if (!trimmed) return '';

  const boldMatches = [...trimmed.matchAll(/\*\*([^*\n]{4,90})\*\*/g)];
  if (boldMatches.length > 0) {
    const latest = boldMatches[boldMatches.length - 1]?.[1]?.trim();
    if (latest) return latest;
  }

  const lines = trimmed
    .split('\n')
    .map((l) => l.replace(/^[#>*\-\d.\s]+/, '').trim())
    .filter((l) => l.length >= 6);

  return lines[lines.length - 1] ?? '';
}

function formatThoughtDuration(ms?: number): string {
  if (ms === undefined || ms < 200) return 'Thought process';
  return `Thought for ${(ms / 1000).toFixed(1)}s`;
}

export function ThinkingBlock({
  thoughts = '',
  thinkingMs,
  isThinking,
}: ThinkingBlockProps) {
  const [expanded, setExpanded] = useState(false);

  const summary = useMemo(() => extractThoughtSummary(thoughts), [thoughts]);
  const hasThoughts = thoughts.trim().length > 0;

  if (!isThinking && !hasThoughts) {
    return null;
  }

  return (
    <div
      className={
        SHOW_THOUGHT_DIVIDERS
          ? 'py-1.5 border-y border-black/[0.06] dark:border-white/[0.08]'
          : undefined
      }
    >
      <button
        type="button"
        onClick={() => {
          if (hasThoughts) setExpanded((prev) => !prev);
        }}
        disabled={!hasThoughts}
        aria-expanded={expanded}
        className={`group w-full flex items-center gap-2 py-1 text-left transition-opacity ${
          hasThoughts ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
        }`}
      >
        {isThinking ? (
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-[#7C3AED] dark:bg-[#A78BFA] animate-pulse shrink-0"
          />
        ) : (
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={VESPER_SPRING}
            className="text-[#645E78] dark:text-[#9E97B5] shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.span>
        )}

        <span
          className={`text-[13px] font-medium tracking-tight whitespace-nowrap shrink-0 ${
            isThinking
              ? 'text-[#5B21B6] dark:text-[#C4B5FD]'
              : 'text-[#645E78] dark:text-[#9E97B5]'
          }`}
        >
          {isThinking ? 'Thinking…' : formatThoughtDuration(thinkingMs)}
        </span>

        {!expanded && summary && (
          <>
            <span
              aria-hidden="true"
              className="text-xs text-[#645E78]/40 dark:text-[#9E97B5]/40 shrink-0"
            >
              ·
            </span>
            <span className="text-xs text-[#645E78]/80 dark:text-[#9E97B5]/80 truncate min-w-0">
              {summary}
            </span>
          </>
        )}
      </button>

      <AnimatePresence initial={false}>
        {expanded && hasThoughts && (
          <motion.div
            key="thinking-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: VESPER_EASE }}
            className="overflow-hidden"
          >
            <div className="mt-1.5 ml-1.5 pl-3.5 border-l border-[#6D28D9]/25 dark:border-[#A78BFA]/25 py-0.5 text-[13px] text-[#4A4361]/90 dark:text-[#B9B2CE]/90 leading-relaxed">
              <MarkdownRenderer content={thoughts} compact />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
