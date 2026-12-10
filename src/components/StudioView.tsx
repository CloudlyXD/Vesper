import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import type { StudioTemplate, WrapPersona } from '../types';
import {
  DEFAULT_STUDIO_TEMPLATES,
  extractTemplateVariables,
  interpolateTemplate,
} from '../utils/wraps';

interface StudioViewProps {
  wraps: WrapPersona[];
  onRunTemplateInChat: (wrapId: string, prompt: string) => void;
}

export function StudioView({ wraps, onRunTemplateInChat }: StudioViewProps) {
  const [selectedId, setSelectedId] = useState(DEFAULT_STUDIO_TEMPLATES[0].id);
  const [valuesByTemplate, setValuesByTemplate] = useState<
    Record<string, Record<string, string>>
  >(() => {
    const init: Record<string, Record<string, string>> = {};
    for (const tpl of DEFAULT_STUDIO_TEMPLATES) {
      init[tpl.id] = { ...tpl.placeholders };
    }
    return init;
  });
  const [copied, setCopied] = useState(false);

  const selected: StudioTemplate =
    DEFAULT_STUDIO_TEMPLATES.find((t) => t.id === selectedId) ??
    DEFAULT_STUDIO_TEMPLATES[0];

  const variables = useMemo(
    () => extractTemplateVariables(selected.template),
    [selected.template],
  );

  const currentValues = valuesByTemplate[selected.id] ?? {};
  const compiledPrompt = interpolateTemplate(selected.template, currentValues);
  const targetWrap = wraps.find((w) => w.id === selected.wrapId) ?? wraps[0];

  const updateVar = (key: string, val: string) => {
    setValuesByTemplate((prev) => ({
      ...prev,
      [selected.id]: {
        ...(prev[selected.id] ?? {}),
        [key]: val,
      },
    }));
  };

  const handleResetExample = () => {
    setValuesByTemplate((prev) => ({
      ...prev,
      [selected.id]: { ...selected.placeholders },
    }));
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(compiledPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-20 md:py-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
            Prompt Studio
          </h1>
          <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
            Compose structured prompts with reusable slots and launch directly into a wrap thread.
          </p>
        </div>

        {/* Template Selector Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {DEFAULT_STUDIO_TEMPLATES.map((tpl) => {
            const active = tpl.id === selected.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                className={`p-4 rounded-[22px] text-left transition-all active:scale-[0.985] ios-glass-card ${active
                  ? 'ring-1 ring-[#6D28D9]/45 dark:ring-[#8B5CF6]/55 bg-white/85 dark:bg-[#221C38]/80'
                  : 'hover:bg-white/80 dark:hover:bg-[#1C182D]/75'
                  }`}
              >
                <span className="block text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  {tpl.title}
                </span>
                <span className="block text-xs text-[#645E78] dark:text-[#9E97B5] mt-1 line-clamp-2">
                  {tpl.description}
                </span>
              </button>
            );
          })}
        </div>

        {/* Split Studio Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Variable Inputs */}
          <section className="rounded-[26px] ios-glass-card p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  Variables
                </h2>
                <button
                  type="button"
                  onClick={handleResetExample}
                  className="text-xs font-medium text-[#6D28D9] dark:text-[#A78BFA] hover:underline whitespace-nowrap"
                >
                  Load example
                </button>
              </div>

              {variables.map((variable) => {
                const value = currentValues[variable] ?? '';
                const isLong =
                  variable === 'details' ||
                  variable === 'draft' ||
                  variable === 'requirements';
                return (
                  <div key={variable} className="space-y-1.5">
                    <label
                      htmlFor={`studio-var-${variable}`}
                      className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB] capitalize"
                    >
                      {variable}
                    </label>
                    {isLong ? (
                      <textarea
                        id={`studio-var-${variable}`}
                        rows={3}
                        value={value}
                        onChange={(e) => updateVar(variable, e.target.value)}
                        className="w-full p-3 rounded-xl text-sm bg-white/60 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:bg-white/90 dark:focus:bg-white/[0.09] focus:outline-none resize-none transition-all"
                      />
                    ) : (
                      <input
                        id={`studio-var-${variable}`}
                        type="text"
                        value={value}
                        onChange={(e) => updateVar(variable, e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:bg-white/90 dark:focus:bg-white/[0.09] focus:outline-none transition-all"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-[#645E78] dark:text-[#9E97B5] pt-2">
              Target wrap: <span className="font-medium text-[#14111E] dark:text-[#F4F2FA]">{targetWrap.name}</span>
            </p>
          </section>

          {/* Live Compiled Preview */}
          <section className="rounded-[26px] ios-glass-card p-5 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  Compiled Prompt
                </h2>
                <span className="text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                  {compiledPrompt.length} chars
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-white/55 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.07] text-sm leading-relaxed text-[#1E1930] dark:text-[#E5E0F5] whitespace-pre-wrap min-h-[180px]">
                {compiledPrompt}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onRunTemplateInChat(targetWrap.id, compiledPrompt)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium ios-plum-button text-white transition-all active:scale-[0.98] whitespace-nowrap"
              >
                <span>Run in Chat</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/18 hover:bg-[#6D28D9]/18 dark:hover:bg-[#8B5CF6]/28 text-[#5B21B6] dark:text-[#DDD6FE] transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
