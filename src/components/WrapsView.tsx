import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Lock, Pin, Plus, Trash2 } from 'lucide-react';
import type { PlanId, ReasoningMode, WrapCategory, WrapPersona } from '../types';
import { canCreateCustomWrap, getPlanById } from '../utils/billing';
import { getModeLabel, validateWrapInput } from '../utils/wraps';
import { IosBottomSheet } from './IosBottomSheet';
import { IosSegmentedControl } from './IosSegmentedControl';
import { WrapIcon } from './WrapIcon';

interface WrapsViewProps {
  wraps: WrapPersona[];
  planId: PlanId;
  onStartChatWithWrap: (wrapId: string) => void;
  onCreateWrap: (wrap: WrapPersona) => void;
  onTogglePinWrap: (wrapId: string) => void;
  onDeleteWrap: (wrapId: string) => void;
  onOpenBilling: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: WrapCategory; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Strategy', label: 'Strategy' },
  { value: 'Engineering', label: 'Engineering' },
  { value: 'Writing', label: 'Writing' },
  { value: 'Custom', label: 'Custom' },
];

const ICON_CHOICES: Array<{ id: WrapPersona['iconName']; label: string }> = [
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'code', label: 'Code' },
  { id: 'feather', label: 'Editorial' },
  { id: 'layers', label: 'Brief' },
  { id: 'compass', label: 'Design' },
  { id: 'book', label: 'Tutor' },
];

export function WrapsView({
  wraps,
  planId,
  onStartChatWithWrap,
  onCreateWrap,
  onTogglePinWrap,
  onDeleteWrap,
  onOpenBilling,
}: WrapsViewProps) {
  const [category, setCategory] = useState<WrapCategory>('All');
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [wrapCategory, setWrapCategory] = useState<WrapPersona['category']>('Custom');
  const [defaultMode, setDefaultMode] = useState<ReasoningMode>('balanced');
  const [iconName, setIconName] = useState<WrapPersona['iconName']>('sparkles');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const customCount = wraps.filter((w) => w.isCustom).length;
  const activePlan = getPlanById(planId);
  const canAddCustom = canCreateCustomWrap(planId, customCount);

  const visibleWraps =
    category === 'All' ? wraps : wraps.filter((w) => w.category === category);

  const handleOpenCreate = () => {
    setFormError(null);
    setCreateOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canAddCustom) {
      setFormError('Starter plan supports up to 3 custom wraps. Upgrade to Pro for unlimited wraps.');
      return;
    }

    const err = validateWrapInput({
      name,
      subtitle,
      systemInstruction,
      category: wrapCategory,
      defaultMode,
    });
    if (err) {
      setFormError(err);
      return;
    }

    const newWrap: WrapPersona = {
      id: `wrap-custom-${Date.now()}`,
      name: name.trim(),
      subtitle: subtitle.trim() || 'Custom AI wrap persona',
      category: wrapCategory,
      defaultMode,
      iconName,
      systemInstruction: systemInstruction.trim(),
      starterPrompts: [
        `Help me with ${name.trim().toLowerCase()} on my current project`,
        'Review this draft and suggest three concrete improvements',
      ],
      isCustom: true,
      pinned: true,
    };

    onCreateWrap(newWrap);
    setName('');
    setSubtitle('');
    setSystemInstruction('');
    setFormError(null);
    setCreateOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-20 md:py-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
              AI Wraps
            </h1>
            <p className="text-sm text-[#645E78] dark:text-[#9E97B5] tabular-nums">
              Focused system personas tuned for engineering, writing, and product strategy ·{' '}
              {activePlan.customWrapLimit === null
                ? `${customCount} custom (Unlimited)`
                : `${customCount}/${activePlan.customWrapLimit} custom on ${activePlan.name}`}
            </p>
          </div>
          {canAddCustom ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium ios-plum-button text-white transition-all whitespace-nowrap shrink-0 active:scale-[0.97]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Wrap</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenBilling}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE] hover:bg-[#6D28D9]/18 transition-all whitespace-nowrap shrink-0"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>Unlock Unlimited Wraps</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 pb-3 sm:pb-4 mb-1 sm:mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <IosSegmentedControl
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={setCategory}
            layoutId="wraps-category-filter"
            ariaLabel="Filter wraps by category"
            size="sm"
          />
        </div>

        {visibleWraps.length === 0 ? (
          <div className="rounded-3xl ios-glass-card p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
              No wraps in {category} yet
            </p>
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
              Create a custom wrap with your own system instructions and default reasoning mode.
            </p>
            <button
              type="button"
              onClick={canAddCustom ? handleOpenCreate : onOpenBilling}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl text-xs font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE]"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{canAddCustom ? 'Create Wrap' : 'Upgrade to Pro'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleWraps.map((wrap) => (
              <div
                key={wrap.id}
                className="flex flex-col justify-between p-5 rounded-[26px] ios-glass-card hover:bg-white/80 dark:hover:bg-[#1E1930]/75 transition-all space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="w-10 h-10 rounded-2xl bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#DDD6FE] border border-white/60 dark:border-white/[0.08] flex items-center justify-center shrink-0">
                      <WrapIcon name={wrap.iconName} variant="whiteBg" className="w-5 h-5" />
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTogglePinWrap(wrap.id)}
                        aria-label={
                          wrap.pinned ? `Unpin ${wrap.name}` : `Pin ${wrap.name}`
                        }
                        className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${wrap.pinned
                          ? 'text-[#6D28D9] dark:text-[#DDD6FE] bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20'
                          : 'text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                          }`}
                      >
                        <Pin className="w-4 h-4" aria-hidden="true" />
                      </button>
                      {wrap.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteWrap(wrap.id)}
                          aria-label={`Delete custom wrap ${wrap.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#645E78] dark:text-[#9E97B5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <h2 className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                      {wrap.name}
                    </h2>
                    <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-1">
                      {wrap.category} · {getModeLabel(wrap.defaultMode)}
                    </p>
                  </div>

                  <p className="text-sm text-[#4A4361] dark:text-[#C5BEDB] leading-relaxed line-clamp-2">
                    {wrap.subtitle}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onStartChatWithWrap(wrap.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/18 hover:bg-[#6D28D9]/16 dark:hover:bg-[#8B5CF6]/28 text-[#5B21B6] dark:text-[#DDD6FE] transition-colors active:scale-[0.98]"
                >
                  <span>Start Chat</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <IosBottomSheet
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormError(null);
        }}
        title="Create Custom Wrap"
        subtitle="Define a reusable persona and instruction set"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-200"
            >
              {formError}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="wrap-name"
              className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
            >
              Wrap Name
            </label>
            <input
              id="wrap-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Product Critic"
              className="w-full h-11 px-3.5 rounded-xl text-sm bg-[#F7F6FA] dark:bg-[#1B172A] border border-[#E4DFF0] dark:border-[#2C2642] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wrap-subtitle"
              className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
            >
              Short Description
            </label>
            <input
              id="wrap-subtitle"
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Concise UX and scope reviews"
              className="w-full h-11 px-3.5 rounded-xl text-sm bg-[#F7F6FA] dark:bg-[#1B172A] border border-[#E4DFF0] dark:border-[#2C2642] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="wrap-category"
                className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
              >
                Category
              </label>
              <select
                id="wrap-category"
                value={wrapCategory}
                onChange={(e) =>
                  setWrapCategory(e.target.value as WrapPersona['category'])
                }
                className="w-full h-11 px-3 rounded-xl text-sm bg-[#F7F6FA] dark:bg-[#1B172A] border border-[#E4DFF0] dark:border-[#2C2642] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="Custom">Custom</option>
                <option value="Strategy">Strategy</option>
                <option value="Engineering">Engineering</option>
                <option value="Writing">Writing</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="wrap-mode"
                className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
              >
                Default Reasoning
              </label>
              <select
                id="wrap-mode"
                value={defaultMode}
                onChange={(e) => setDefaultMode(e.target.value as ReasoningMode)}
                className="w-full h-11 px-3 rounded-xl text-sm bg-[#F7F6FA] dark:bg-[#1B172A] border border-[#E4DFF0] dark:border-[#2C2642] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="instant">Instant</option>
                <option value="balanced">Balanced</option>
                <option value="deep">Deep Think</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]">
              Icon
            </span>
            <div className="grid grid-cols-6 gap-2">
              {ICON_CHOICES.map((choice) => {
                const active = iconName === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => setIconName(choice.id)}
                    aria-label={`Select ${choice.label} icon`}
                    className={`min-h-[44px] flex items-center justify-center rounded-xl border transition-colors ${active
                      ? 'bg-[#6D28D9] text-white border-[#6D28D9]'
                      : 'bg-[#F7F6FA] dark:bg-[#1B172A] text-[#645E78] dark:text-[#9E97B5] border-[#E4DFF0] dark:border-[#2C2642]'
                      }`}
                  >
                    <WrapIcon name={choice.id} active={active} variant="whiteBg" className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="wrap-instruction"
              className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
            >
              System Instruction
            </label>
            <textarea
              id="wrap-instruction"
              rows={4}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Describe the assistant role, tone, formatting constraints, and priorities..."
              className="w-full p-3.5 rounded-xl text-sm bg-[#F7F6FA] dark:bg-[#1B172A] border border-[#E4DFF0] dark:border-[#2C2642] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setFormError(null);
              }}
              className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-[#F3F0FA] dark:hover:bg-[#1F1A30]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium bg-[#6D28D9] hover:bg-[#5B21B6] text-white transition-colors"
            >
              Save Wrap
            </button>
          </div>
        </form>
      </IosBottomSheet>
    </div>
  );
}
