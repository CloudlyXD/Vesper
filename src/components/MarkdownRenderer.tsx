import { memo, useMemo, useState, Fragment } from 'react';
import { Check, Copy } from 'lucide-react';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { parseInlineTokens, parseMarkdownBlocks } from '../utils/markdown';
import { InlineVisual, looksLikeVisual, parseVisual, VisualFallback } from './genui/InlineVisual';

const Formula = memo(function Formula({tex, display}: {tex: string; display: boolean}) {
  if (tex.length > 8192) return <span>{tex}</span>;
  // Keep short scientific labels in the surrounding prose font and weight.
  if (!display) {
    const label = /^(?:([A-Z]{1,12})|\\(?:mathrm|text)\{([A-Z]{1,12})\})_(?:([0-9])|\{([0-9]{1,4})\})$/.exec(tex);
    if (label) {
      return <span className="whitespace-nowrap">{label[1] ?? label[2]}<sub className="text-[72%] leading-none">{label[3] ?? label[4]}</sub></span>;
    }
  }
  try {
    const html = katex.renderToString(tex, {
      displayMode: display, trust: false, throwOnError: true,
      maxExpand: 500, maxSize: 12, strict: 'ignore',
    });
    return <span className={display ? 'block max-w-full overflow-x-auto py-1' : 'inline [&_.katex]:text-[1em]'}
      dangerouslySetInnerHTML={{__html:html}}/>;
  } catch {
    return <span className="break-words">{tex}</span>;
  }
});

function InlineContent({ text, depth = 0 }: { text: string; depth?: number }) {
  const tokens = parseInlineTokens(text);
  const renderNested = (val: string) =>
    depth < 3 ? <InlineContent text={val} depth={depth + 1} /> : val;

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'math') {
          return <Formula key={idx} tex={token.value} display={token.display}/>;
        }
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
  streaming = false,
}: {
  content: string;
  compact?: boolean;
  streaming?: boolean;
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
        if (block.type === 'math') return <Formula key={index} tex={block.text} display/>;
        if (block.type === 'table') {
          return <div key={index} className="max-w-full overflow-x-auto" tabIndex={0}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead><tr>{block.headers.map((cell,j) =>
                <th key={j} scope="col" style={{textAlign:block.align[j]}} className="min-w-20 py-2 pr-4 font-semibold">
                  <InlineContent text={cell}/>
                </th>)}</tr></thead>
              <tbody>{block.rows.map((row,i) =>
                <tr key={i} className="border-t border-current/15">{row.map((cell,j) =>
                  <td key={j} style={{textAlign:block.align[j]}} className="py-2 pr-4 align-top">
                    <InlineContent text={cell}/>
                  </td>)}</tr>)}</tbody>
            </table>
          </div>;
        }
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

        if (block.type === 'code' || block.type === 'paragraph') {
          const language = block.type === 'code' ? block.language.toLowerCase() : 'text';
          const source = block.type === 'code' ? block.code : block.text;
          const marked = /^(visual|visualization|visual-json|json visual|visual json|genui|dashboard)$/.test(language);
          if (marked || (['json','text','jsonc'].includes(language) && looksLikeVisual(source))) {
            if (streaming && index === blocks.length - 1 && !content.trimEnd().endsWith('```')) {
              return <p key={index} role="status" className="text-sm opacity-70 motion-safe:animate-pulse">Building visual…</p>;
            }
            const visual = parseVisual(source);
            if (visual) return <InlineVisual key={index} visual={visual} />;
            if (marked) return <VisualFallback key={index} source={source}/>;
          }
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
