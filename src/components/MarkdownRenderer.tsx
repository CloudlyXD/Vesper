import { memo, useMemo, useState, Fragment } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseInlineTokens, parseMarkdownBlocks } from '../utils/markdown';

function InlineContent({ text, depth = 0 }: { text: string; depth?: number }) {
  const tokens = parseInlineTokens(text);
  const renderNested = (val: string) =>
    depth < 3 ? <InlineContent text={val} depth={depth + 1} /> : val;

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'bold_italic') {
          return (
            <strong key={idx} className="font-semibold italic text-[#14111E] dark:text-white">
              {renderNested(token.value)}
            </strong>
          );
        }
        if (token.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#14111E] dark:text-white">
              {renderNested(token.value)}
            </strong>
          );
        }
        if (token.type === 'italic') {
          return (
            <em key={idx} className="italic">
              {renderNested(token.value)}
            </em>
          );
        }
        if (token.type === 'link') {
          return (
            <a
              key={idx}
              href={token.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#6D28D9] dark:text-[#A78BFA] underline decoration-[#6D28D9]/35 dark:decoration-[#A78BFA]/35 underline-offset-2 hover:decoration-[#6D28D9] dark:hover:decoration-[#A78BFA] transition-colors"
            >
              {renderNested(token.label)}
            </a>
          );
        }
        if (token.type === 'code') {
          return (
            <code
              key={idx}
              className="font-mono text-[0.86em] px-1.5 py-0.5 rounded-md bg-[#EFEBF9] dark:bg-[#241E38] text-[#5B21B6] dark:text-[#C4B5FD]"
            >
              {token.value}
            </code>
          );
        }
        return <Fragment key={idx}>{token.value}</Fragment>;
      })}
    </>
  );
}

function CodeCard({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="my-3.5 rounded-2xl overflow-hidden ios-glass-card">
      <div className="flex items-center justify-between px-4 py-2 border-b border-black/[0.05] dark:border-white/[0.07] bg-white/45 dark:bg-white/[0.03]">
        <span className="font-mono text-xs text-[#645E78] dark:text-[#9E97B5]">
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Code copied' : `Copy ${language} code`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-medium text-[#5B21B6] dark:text-[#C4B5FD] hover:bg-[#EAE3FA] dark:hover:bg-[#25203A] transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono text-[#1E1930] dark:text-[#E5E0F5]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  compact = false,
}: {
  content: string;
  compact?: boolean;
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  return (
    <div
      className={
        compact
          ? 'space-y-1.5 text-[13px] leading-[1.58] text-[#4A4361] dark:text-[#D1CCE3]'
          : 'space-y-2.5 text-[15px] leading-[1.65] text-[#262134] dark:text-[#E2DDF2]'
      }
    >
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h2 key={index} className="text-lg font-semibold text-[#14111E] dark:text-white pt-1">
                <InlineContent text={block.text} />
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={index} className="text-base font-semibold text-[#14111E] dark:text-white pt-1">
                <InlineContent text={block.text} />
              </h3>
            );
          }
          return (
            <h4 key={index} className="text-[15px] font-semibold text-[#14111E] dark:text-white pt-0.5">
              <InlineContent text={block.text} />
            </h4>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={index}
              className="my-4 border-0 h-px bg-black/[0.08] dark:bg-white/[0.1]"
            />
          );
        }

        if (block.type === 'code') {
          return <CodeCard key={index} language={block.language} code={block.code} />;
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={index}
              className="px-4 py-2.5 rounded-xl bg-[#F4F1FA] dark:bg-[#191626] border border-[#E6E0F4] dark:border-[#2A2440] text-sm text-[#4A4361] dark:text-[#C5BEDB]"
            >
              <InlineContent text={block.text} />
            </blockquote>
          );
        }

        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul';
          return (
            <Tag
              key={index}
              className={`space-y-1.5 pl-5 ${block.ordered ? 'list-decimal' : 'list-disc'} marker:text-[#6D28D9] dark:marker:text-[#A78BFA]`}
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="pl-1">
                  <InlineContent text={item} />
                </li>
              ))}
            </Tag>
          );
        }

        return (
          <p key={index}>
            <InlineContent text={block.text} />
          </p>
        );
      })}
    </div>
  );
});
