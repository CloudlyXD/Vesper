import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronRight,
  CreditCard,
  Download,
  LogOut,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { VESPER_BOUNCE_SPRING, VESPER_EASE } from '../utils/motion';
import type {
  AppSettings,
  ChatThread,
  ChatVibe,
  PersonalizationPrefs,
  ReasoningMode,
  SettingsPage,
  ThemePreference,
  UserProfile,
} from '../types';
import { getPlanById } from '../utils/billing';
import { IosBottomSheet } from './IosBottomSheet';
import { IosSegmentedControl } from './IosSegmentedControl';

interface SettingsViewProps {
  page: SettingsPage;
  onChangePage: (page: SettingsPage) => void;
  settings: AppSettings;
  personalization: PersonalizationPrefs;
  threads: ChatThread[];
  profile: UserProfile | null;
  isSignedIn: boolean;
  onRequireSignIn: (reason?: string) => void;
  onSignOut: () => Promise<void>;
  onOpenBilling: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onUpdatePersonalization: (partial: Partial<PersonalizationPrefs>) => void;
  onResetWorkspace: () => void;
}

type PromptEditorTarget = 'instructions' | 'about';

const SHOW_BIRTHDAY_RESET_TEST_BUTTON = true;
const CUSTOM_INSTRUCTIONS_MAX = 1500;
const ABOUT_USER_MAX = 600;

const BIRTHDAY_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const CUSTOM_PROMPT_PRESETS: Array<{
  id: string;
  label: string;
  instructions: string;
}> = [
    {
      id: 'short',
      label: 'Short & Sweet',
      instructions:
        'Get straight to the point without long intros or fluff. Use short paragraphs or quick bullet points so everything is easy to read at a glance.',
    },
    {
      id: 'warm',
      label: 'Warm & Supportive',
      instructions:
        'Be kind, encouraging, and easy to talk to—like a thoughtful friend who gives clear advice without ever sounding stiff or robotic.',
    },
    {
      id: 'simple',
      label: 'Explain Simply',
      instructions:
        'Break things down in plain, everyday language with real-life examples and zero confusing jargon. Go step by step whenever a topic is big.',
    },
    {
      id: 'honest',
      label: 'Honest & Practical',
      instructions:
        'Give me your honest, realistic take instead of just agreeing with me. Point out anything I might be overlooking and suggest clear next steps.',
    },
  ];

function formatBirthdayDisplay(mmdd?: string): string {
  if (!mmdd) return '';
  const [m, d] = mmdd.split('-');
  const monthLabel = BIRTHDAY_MONTHS[Number(m) - 1];
  if (!monthLabel || !d) return mmdd;
  return `${monthLabel} ${Number(d)}`;
}

function SectionGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      {title && (
        <h2 className="px-1.5 text-xs font-medium text-[#645E78] dark:text-[#9E97B5]">
          {title}
        </h2>
      )}
      <div className="rounded-[24px] ios-glass-card overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.07]">
        {children}
      </div>
    </div>
  );
}

function SettingsNavRow({
  icon: Icon,
  label,
  subtitle,
  value,
  badgeDot,
  onClick,
}: {
  icon?: typeof SlidersHorizontal;
  label: string;
  subtitle: string;
  value?: string;
  badgeDot?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[60px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] active:bg-black/[0.03] dark:active:bg-white/[0.07] transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <Icon className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA] truncate">
              {label}
            </p>
            {badgeDot && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#6D28D9] dark:bg-[#A78BFA] shrink-0"
                aria-label="Active"
              />
            )}
          </div>
          <p className="text-xs text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {value && (
          <span className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] hidden sm:inline">
            {value}
          </span>
        )}
        <ChevronRight className="w-4 h-4 text-[#645E78]/80 dark:text-[#9E97B5]/80" aria-hidden="true" />
      </div>
    </button>
  );
}

function BirthdayControl({
  birthday,
  birthYear,
  lockedUntil,
  onConfirm,
  onReset,
}: {
  birthday?: string;
  birthYear?: number;
  lockedUntil?: number;
  onConfirm: (mmdd: string, year: number) => void;
  onReset: () => void;
}) {
  const [draftMonth, setDraftMonth] = useState(() => birthday?.split('-')[0] ?? '');
  const [draftDay, setDraftDay] = useState(() => birthday?.split('-')[1] ?? '');
  const [draftYear, setDraftYear] = useState(() => (birthYear ? String(birthYear) : ''));
  const [warningOpen, setWarningOpen] = useState(false);

  const currentYear = new Date().getFullYear();
  const isLocked = Boolean(birthday && lockedUntil && Date.now() < lockedUntil);
  const canConfirm =
    Boolean(draftMonth && draftDay && draftYear) &&
    (`${draftMonth}-${draftDay}` !== birthday || Number(draftYear) !== birthYear);

  if (isLocked) {
    return (
      <div className="flex flex-col items-center justify-start gap-2 min-h-[72px]">
        <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.09] text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]">
          {formatBirthdayDisplay(birthday)}
          {birthYear ? `, ${birthYear}` : ''}
        </span>
        {SHOW_BIRTHDAY_RESET_TEST_BUTTON && (
          <button
            type="button"
            onClick={() => {
              setDraftMonth('');
              setDraftDay('');
              setDraftYear('');
              onReset();
            }}
            className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
          >
            Reset
          </button>
        )}
      </div>
    );
  }

  const candidateMmdd = `${draftMonth}-${draftDay}`;
  const candidateYear = Number(draftYear);

  return (
    <>
      <div className="flex flex-col items-center justify-start gap-2.5 min-h-[72px]">
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.09]">
          <select
            aria-label="Birth month"
            value={draftMonth}
            onChange={(e) => setDraftMonth(e.target.value)}
            className="bg-transparent text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] focus:outline-none cursor-pointer pr-1 [&>option]:bg-white [&>option]:dark:bg-[#1E1A2E]"
          >
            <option value="">Month</option>
            {BIRTHDAY_MONTHS.map((label, i) => {
              const val = String(i + 1).padStart(2, '0');
              return (
                <option key={val} value={val}>
                  {label}
                </option>
              );
            })}
          </select>
          <span className="text-xs text-[#645E78]/50 dark:text-[#9E97B5]/50 select-none">
            ·
          </span>
          <select
            aria-label="Birth day"
            value={draftDay}
            onChange={(e) => setDraftDay(e.target.value)}
            className="bg-transparent text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] focus:outline-none cursor-pointer px-0.5 tabular-nums [&>option]:bg-white [&>option]:dark:bg-[#1E1A2E]"
          >
            <option value="">Day</option>
            {Array.from({ length: 31 }).map((_, i) => {
              const val = String(i + 1).padStart(2, '0');
              return (
                <option key={val} value={val}>
                  {i + 1}
                </option>
              );
            })}
          </select>
          <span className="text-xs text-[#645E78]/50 dark:text-[#9E97B5]/50 select-none">
            ·
          </span>
          <select
            aria-label="Birth year"
            value={draftYear}
            onChange={(e) => setDraftYear(e.target.value)}
            className="bg-transparent text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] focus:outline-none cursor-pointer pl-0.5 tabular-nums [&>option]:bg-white [&>option]:dark:bg-[#1E1A2E]"
          >
            <option value="">Year</option>
            {Array.from({ length: currentYear - 1939 }).map((_, i) => {
              const yr = currentYear - i;
              return (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              );
            })}
          </select>
        </div>

        <motion.button
          type="button"
          disabled={!canConfirm}
          whileHover={canConfirm ? { scale: 1.03 } : undefined}
          whileTap={canConfirm ? { scale: 0.94 } : undefined}
          transition={VESPER_BOUNCE_SPRING}
          onClick={() => {
            if (canConfirm) setWarningOpen(true);
          }}
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${canConfirm
            ? 'ios-plum-button text-white cursor-pointer'
            : 'bg-black/[0.06] dark:bg-white/[0.07] text-[#645E78]/60 dark:text-[#9E97B5]/50 cursor-not-allowed'
            }`}
        >
          Confirm
        </motion.button>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {warningOpen && (
              <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: VESPER_EASE }}
                  className="fixed inset-0 bg-black/20 dark:bg-black/35 will-change-[opacity]"
                  onClick={() => setWarningOpen(false)}
                />
                <motion.div
                  initial={{ scale: 0.94, y: 12 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.95, y: 8, opacity: 0 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-10 w-full max-w-[340px] rounded-[24px] ios-glass-composer border p-5 shadow-2xl space-y-4 will-change-transform"
                >
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                      Save birthday as {formatBirthdayDisplay(candidateMmdd)}
                      {candidateYear ? `, ${candidateYear}` : ''}?
                    </h3>
                    <p className="text-xs text-[#4A4361] dark:text-[#B9B2CE] leading-relaxed">
                      Once confirmed, your birthday cannot be changed for 12 months.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setWarningOpen(false)}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                    >
                      Cancel
                    </button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      transition={VESPER_BOUNCE_SPRING}
                      onClick={() => {
                        onConfirm(candidateMmdd, candidateYear);
                        setWarningOpen(false);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold ios-plum-button text-white"
                    >
                      Confirm
                    </motion.button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

function PromptEditorDialog({
  target,
  initialValue,
  onClose,
  onSave,
}: {
  target: PromptEditorTarget;
  initialValue: string;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    const raf = isDesktop
      ? window.requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (!el) return;
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        })
      : 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isInstructions = target === 'instructions';
  const maxLength = isInstructions ? CUSTOM_INSTRUCTIONS_MAX : ABOUT_USER_MAX;
  const isDirty = value !== initialValue;
  const title = isInstructions
    ? 'How should Vesper respond?'
    : 'What should Vesper know about you?';
  const placeholder = isInstructions
    ? 'Example: Keep replies short and easy to read. Explain things simply without jargon. Always give me a few practical options to choose from.'
    : "Optional: what you do, your hobbies, goals, or anything helpful for Vesper to remember (e.g. 'I'm a student who loves quick healthy recipes').";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: VESPER_EASE }}
        className="fixed inset-0 bg-black/20 dark:bg-black/35 will-change-[opacity]"
        onClick={onClose}
      />
      <motion.div
        initial={{ scale: 0.94, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 8, opacity: 0 }}
        transition={VESPER_BOUNCE_SPRING}
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-[460px] rounded-[24px] ios-glass-composer border p-5 shadow-2xl space-y-4 will-change-transform"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
            {title}
          </h3>
          <span className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5] tabular-nums shrink-0">
            {value.length}/{maxLength}
          </span>
        </div>

        <textarea
          ref={textareaRef}
          rows={6}
          maxLength={maxLength}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-2xl px-3.5 py-3 text-[14px] leading-relaxed bg-white/70 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78]/80 dark:placeholder:text-[#9E97B5]/70 focus:border-[#6D28D9] focus:outline-none transition-colors resize-none min-h-[148px] max-h-[280px] vesper-scroll"
        />

        <div className="flex items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
          >
            Cancel
          </button>
          <motion.button
            type="button"
            disabled={!isDirty}
            whileHover={isDirty ? { scale: 1.02 } : undefined}
            whileTap={isDirty ? { scale: 0.96 } : undefined}
            transition={VESPER_BOUNCE_SPRING}
            onClick={() => {
              if (!isDirty) return;
              onSave(value.slice(0, maxLength));
              onClose();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${isDirty
              ? 'ios-plum-button text-white cursor-pointer'
              : 'bg-black/[0.06] dark:bg-white/[0.07] text-[#645E78]/60 dark:text-[#9E97B5]/50 cursor-not-allowed'
              }`}
          >
            Save
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}

function PromptEditorModal({
  target,
  initialValue,
  onClose,
  onSave,
}: {
  target: PromptEditorTarget | null;
  initialValue: string;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {target && (
        <PromptEditorDialog
          key={target}
          target={target}
          initialValue={initialValue}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}

function IosToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5 min-h-[60px]">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">{label}</p>
        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex items-center justify-start h-7 w-12 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] ${checked ? 'bg-[#6D28D9]' : 'bg-[#D7D2E6] dark:bg-[#2F2947]'
          }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${checked ? 'translate-x-5' : 'translate-x-0'
            }`}
        />
      </button>
    </div>
  );
}

const PAGE_TITLES: Record<Exclude<SettingsPage, 'root'>, { title: string; subtitle: string }> = {
  'custom-prompt': {
    title: 'Custom Prompt',
    subtitle: 'Shape how Vesper thinks, speaks, and formats every reply.',
  },
  personalization: {
    title: 'Personalization',
    subtitle: 'Your name, birthday, tone, and Roleplay Theater voice.',
  },
  general: {
    title: 'General & Appearance',
    subtitle: 'Theme, response depth, streaming, and keyboard behavior.',
  },
  data: {
    title: 'Data & Privacy',
    subtitle: 'Export your conversation history or reset local storage.',
  },
};

export function SettingsView({
  page,
  onChangePage,
  settings,
  personalization,
  threads,
  profile,
  isSignedIn,
  onRequireSignIn,
  onSignOut,
  onOpenBilling,
  onUpdateSettings,
  onUpdatePersonalization,
  onResetWorkspace,
}: SettingsViewProps) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<PromptEditorTarget | null>(null);
  const [pressedEditorRow, setPressedEditorRow] = useState<PromptEditorTarget | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [page]);

  const savedInstructions = personalization.customInstructions ?? '';
  const savedAboutUser = personalization.aboutUser ?? '';
  const customPromptEnabled = personalization.customPromptEnabled !== false;
  const hasPromptContent = Boolean(savedInstructions.trim() || savedAboutUser.trim());
  const hasActiveCustomPrompt = customPromptEnabled && hasPromptContent;

  const activePlan = getPlanById(profile?.planId ?? 'starter');
  const savedThreadsCount = threads.filter(
    (t) => t.messages.length > 0 || (t.messageCount ?? 0) > 0,
  ).length;
  const quotaPct =
    profile && profile.messageQuota > 0
      ? Math.min(100, Math.round((profile.messagesUsed / profile.messageQuota) * 100))
      : 0;

  const handleExport = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), threads }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'vesper-chats.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const depthLabel =
    settings.defaultMode === 'instant'
      ? 'Quick'
      : settings.defaultMode === 'deep'
        ? 'Deep'
        : 'Balanced';
  const themeLabel = settings.theme === 'dark' ? 'Dark' : 'Light';
  const vibeLabel =
    personalization.chatVibe.charAt(0).toUpperCase() + personalization.chatVibe.slice(1);
  const customPromptStatusValue = !customPromptEnabled
    ? 'Paused'
    : hasPromptContent
      ? 'Active'
      : 'Not set';

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto [scrollbar-gutter:stable] vesper-scroll px-4 sm:px-6 lg:px-10 pt-[84px] md:pt-20 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] md:pb-12"
    >
      <div className="max-w-2xl mx-auto">
        <AnimatePresence mode="wait" initial={false}>
          {page === 'root' ? (
            <motion.div
              key="settings-root"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18, ease: VESPER_EASE }}
              className="space-y-6"
            >
              {/* Settled Header */}
              <div className="space-y-1 px-0.5">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
                  Settings
                </h1>
                <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
                  Manage your account, customize Vesper, and tune your preferences.
                </p>
              </div>

              {/* Account & Plan Hero Card */}
              <SectionGroup title="Account">
                {isSignedIn && profile ? (
                  <>
                    <div className="flex items-center justify-between gap-3 px-4 py-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {profile.photoURL ? (
                          <img
                            src={profile.photoURL}
                            alt={profile.displayName}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-full object-cover shrink-0 border border-white/80 dark:border-white/15"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full ios-plum-button text-white text-sm font-semibold flex items-center justify-center shrink-0">
                            {profile.displayName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate">
                              {profile.displayName}
                            </p>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#6D28D9]/12 text-[#6D28D9] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD] shrink-0">
                              {activePlan.name}
                            </span>
                          </div>
                          <p className="text-xs text-[#645E78] dark:text-[#9E97B5] truncate mt-0.5">
                            {profile.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onSignOut()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>

                    <div className="px-4 py-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#4A4361] dark:text-[#C5BEDB]">
                          Monthly usage
                        </span>
                        <span className="text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                          {profile.messagesUsed.toLocaleString()} /{' '}
                          {profile.messageQuota.toLocaleString()} ({quotaPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] transition-all duration-300"
                          style={{ width: `${quotaPct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onOpenBilling}
                      className="w-full flex items-center justify-between px-4 py-3.5 min-h-[54px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <CreditCard
                          className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]"
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          Manage Plan &amp; Billing
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#645E78]" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
                      <div>
                        <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                          Guest Mode
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                          Sign in with Google to save your chats, custom prompts, and characters.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRequireSignIn(
                            'Sign in with Google to save your chats, custom prompts, and characters.',
                          )
                        }
                        className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold ios-plum-button text-white shrink-0"
                      >
                        Sign in with Google
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenBilling}
                      className="w-full flex items-center justify-between px-4 py-3.5 min-h-[54px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <CreditCard
                          className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]"
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          View Plans &amp; Pricing
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#645E78]" aria-hidden="true" />
                    </button>
                  </>
                )}
              </SectionGroup>

              {/* Intelligence & Personalization Group */}
              <SectionGroup title="Intelligence & Personalization">
                <SettingsNavRow
                  label="Custom Prompt"
                  subtitle={
                    hasPromptContent
                      ? (savedInstructions.trim() || savedAboutUser.trim())
                      : 'Persistent instructions and context for Vesper'
                  }
                  value={customPromptStatusValue}
                  badgeDot={hasActiveCustomPrompt}
                  onClick={() => onChangePage('custom-prompt')}
                />
                <SettingsNavRow
                  label="Personalization"
                  subtitle={
                    personalization.nickname.trim()
                      ? `Calls you ${personalization.nickname.trim()} · ${vibeLabel}`
                      : `Tone: ${vibeLabel}`
                  }
                  value={vibeLabel}
                  onClick={() => onChangePage('personalization')}
                />
              </SectionGroup>

              {/* App & Data Group */}
              <SectionGroup title="App & Data">
                <SettingsNavRow
                  icon={SlidersHorizontal}
                  label="General & Appearance"
                  subtitle="Theme, response depth, streaming, and shortcuts"
                  value={`${themeLabel} · ${depthLabel}`}
                  onClick={() => onChangePage('general')}
                />
                <SettingsNavRow
                  icon={ShieldCheck}
                  label="Data & Privacy"
                  subtitle={`${savedThreadsCount} saved ${savedThreadsCount === 1 ? 'conversation' : 'conversations'} on device`}
                  onClick={() => onChangePage('data')}
                />
              </SectionGroup>
            </motion.div>
          ) : (
            <motion.div
              key={`settings-${page}`}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.18, ease: VESPER_EASE }}
              className="space-y-6"
            >
              {/* Subpage Header (Back to Settings lives in the top app bar) */}
              <div className="space-y-1 px-0.5">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
                  {PAGE_TITLES[page].title}
                </h1>
                <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
                  {PAGE_TITLES[page].subtitle}
                </p>
              </div>

              {page === 'custom-prompt' && (
                <div className="space-y-5">
                  {/* Master Toggle + Presets */}
                  <div className="rounded-[24px] ios-glass-card p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                            Enable Custom Prompt
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${customPromptEnabled
                              ? 'bg-[#6D28D9]/12 text-[#6D28D9] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]'
                              : 'bg-black/[0.05] text-[#645E78] dark:bg-white/[0.08] dark:text-[#9E97B5]'
                              }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${customPromptEnabled
                                ? 'bg-[#6D28D9] dark:bg-[#A78BFA]'
                                : 'bg-[#645E78]/50'
                                }`}
                            />
                            {customPromptEnabled ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                          Toggle off anytime without losing your saved instructions.
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={customPromptEnabled}
                        aria-label="Enable custom prompt"
                        onClick={() =>
                          onUpdatePersonalization({ customPromptEnabled: !customPromptEnabled })
                        }
                        className={`relative inline-flex items-center justify-start h-7 w-12 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] ${customPromptEnabled
                          ? 'bg-[#6D28D9]'
                          : 'bg-[#D7D2E6] dark:bg-[#2F2947]'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${customPromptEnabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-black/[0.05] dark:border-white/[0.07]">
                      <p className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5]">
                        Starter Presets
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {CUSTOM_PROMPT_PRESETS.map((preset) => {
                          const isSelected =
                            savedInstructions.trim() === preset.instructions.trim();
                          return (
                            <motion.button
                              key={preset.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              transition={VESPER_BOUNCE_SPRING}
                              onClick={() =>
                                onUpdatePersonalization({
                                  customInstructions: preset.instructions,
                                })
                              }
                              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${isSelected
                                ? 'bg-[#6D28D9] text-white border-[#6D28D9] shadow-sm'
                                : 'bg-white/60 dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.09] text-[#4A4361] dark:text-[#C5BEDB] hover:bg-white dark:hover:bg-white/[0.1]'
                                }`}
                            >
                              {preset.label}
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Clickable Rows Opening Floating Frosted-Glass Editors */}
                  <div
                    className={`rounded-[24px] ios-glass-card overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.07] transition-opacity duration-200 ${customPromptEnabled ? 'opacity-100' : 'opacity-60'
                      }`}
                  >
                    <button
                      type="button"
                      onPointerDown={() => setPressedEditorRow('instructions')}
                      onPointerUp={() => setPressedEditorRow(null)}
                      onPointerCancel={() => setPressedEditorRow(null)}
                      onPointerLeave={() => setPressedEditorRow(null)}
                      onClick={(e) => {
                        setPressedEditorRow(null);
                        e.currentTarget.blur();
                        setEditorTarget('instructions');
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-4 min-h-[68px] text-left touch-manipulation [-webkit-tap-highlight-color:transparent] transition-[background-color,transform] duration-100 ${
                        pressedEditorRow === 'instructions'
                          ? 'bg-black/[0.06] dark:bg-white/[0.1] scale-[0.985]'
                          : 'hover:bg-white/60 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          How should Vesper respond?
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] truncate">
                          {savedInstructions.trim()
                            ? savedInstructions.trim()
                            : 'Tap to add response style & formatting rules'}
                        </p>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-[#645E78]/80 dark:text-[#9E97B5]/80 shrink-0"
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      onPointerDown={() => setPressedEditorRow('about')}
                      onPointerUp={() => setPressedEditorRow(null)}
                      onPointerCancel={() => setPressedEditorRow(null)}
                      onPointerLeave={() => setPressedEditorRow(null)}
                      onClick={(e) => {
                        setPressedEditorRow(null);
                        e.currentTarget.blur();
                        setEditorTarget('about');
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-4 min-h-[68px] text-left touch-manipulation [-webkit-tap-highlight-color:transparent] transition-[background-color,transform] duration-100 ${
                        pressedEditorRow === 'about'
                          ? 'bg-black/[0.06] dark:bg-white/[0.1] scale-[0.985]'
                          : 'hover:bg-white/60 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          What should Vesper know about you?
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] truncate">
                          {savedAboutUser.trim()
                            ? savedAboutUser.trim()
                            : 'Optional details like hobbies, goals, or preferences'}
                        </p>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-[#645E78]/80 dark:text-[#9E97B5]/80 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
              )}

              {page === 'personalization' && (
                <div className="space-y-6">
                  <SectionGroup title="Identity">
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="settings-nickname"
                          className="block text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]"
                        >
                          What should Vesper call you?
                        </label>
                        <span className="text-[11px] font-medium text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                          {personalization.nickname.trim().length}/20
                        </span>
                      </div>
                      <input
                        id="settings-nickname"
                        type="text"
                        maxLength={20}
                        value={personalization.nickname}
                        onChange={(e) => {
                          const normalized = e.target.value
                            .replace(/^\s+/, '')
                            .replace(/\s{2,}/g, ' ')
                            .slice(0, 20);
                          onUpdatePersonalization({ nickname: normalized });
                        }}
                        onBlur={() => {
                          const trimmed = personalization.nickname.trim();
                          if (trimmed !== personalization.nickname) {
                            onUpdatePersonalization({ nickname: trimmed });
                          }
                        }}
                        placeholder="Your first name or nickname (optional)"
                        className="w-full h-10 px-3.5 rounded-xl text-sm bg-white/65 dark:bg-white/[0.05] border border-black/[0.07] dark:border-white/[0.09] text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78] dark:placeholder:text-[#9E97B5] focus:border-[#6D28D9] focus:outline-none transition-colors"
                      />
                    </div>

                    <div className="flex flex-col items-center text-center gap-3 px-4 py-4">
                      <div>
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          Birthday
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                          So Vesper knows when to wish you
                        </p>
                      </div>
                      <BirthdayControl
                        birthday={personalization.birthday}
                        birthYear={personalization.birthYear}
                        lockedUntil={personalization.birthdayLockedUntil}
                        onConfirm={(mmdd, year) =>
                          onUpdatePersonalization({
                            birthday: mmdd,
                            birthYear: year,
                            birthdayLockedUntil: Date.now() + 365 * 24 * 60 * 60 * 1000,
                          })
                        }
                        onReset={() =>
                          onUpdatePersonalization({
                            birthday: undefined,
                            birthYear: undefined,
                            birthdayLockedUntil: undefined,
                            birthdayReward: null,
                          })
                        }
                      />
                    </div>
                  </SectionGroup>

                  <SectionGroup title="Voice & Roleplay">
                    <div className="py-3.5 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:px-4">
                      <div className="px-4 sm:px-0">
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          Conversation Style
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                          How Vesper sounds in everyday chats
                        </p>
                      </div>
                      <div className="overflow-x-auto vesper-scroll px-2 pb-1 sm:px-0">
                        <div className="w-max mx-auto sm:mx-0">
                          <IosSegmentedControl<ChatVibe>
                            options={[
                              { value: 'natural', label: 'Natural' },
                              { value: 'concise', label: 'Concise' },
                              { value: 'playful', label: 'Playful' },
                              { value: 'thoughtful', label: 'Thoughtful' },
                            ]}
                            value={personalization.chatVibe}
                            onChange={(chatVibe) => onUpdatePersonalization({ chatVibe })}
                            layoutId="settings-chat-vibe"
                            ariaLabel="Conversation style"
                            size="sm"
                          />
                        </div>
                      </div>
                    </div>

                    <IosToggleRow
                      label="Rich Story Narration"
                      description="Include italicized actions and scene atmosphere in Roleplay Theater"
                      checked={personalization.rpRichNarration}
                      onChange={(rpRichNarration) => onUpdatePersonalization({ rpRichNarration })}
                    />
                  </SectionGroup>
                </div>
              )}

              {page === 'general' && (
                <div className="space-y-6">
                  <SectionGroup title="Appearance & Intelligence">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          Theme
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                          Switch between light and dark surfaces
                        </p>
                      </div>
                      <IosSegmentedControl<ThemePreference>
                        options={[
                          { value: 'light', label: 'Light' },
                          { value: 'dark', label: 'Dark' },
                        ]}
                        value={settings.theme}
                        onChange={(theme) => onUpdateSettings({ theme })}
                        layoutId="settings-theme"
                        ariaLabel="Theme preference"
                        size="sm"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                          Default Response Depth
                        </p>
                        <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                          How detailed replies should be when starting a new chat
                        </p>
                      </div>
                      <IosSegmentedControl<ReasoningMode>
                        options={[
                          { value: 'instant', label: 'Quick' },
                          { value: 'balanced', label: 'Balanced' },
                          { value: 'deep', label: 'Deep' },
                        ]}
                        value={settings.defaultMode}
                        onChange={(defaultMode) => onUpdateSettings({ defaultMode })}
                        layoutId="settings-default-mode"
                        ariaLabel="Default response depth"
                        size="sm"
                      />
                    </div>
                  </SectionGroup>

                  <SectionGroup title="Chat Experience">
                    <IosToggleRow
                      label="Live Typing"
                      description="Stream replies smoothly word by word as they arrive"
                      checked={settings.streamResponses}
                      onChange={(streamResponses) => onUpdateSettings({ streamResponses })}
                    />
                    <IosToggleRow
                      label="Press Enter to Send"
                      description="Use Shift+Enter when you want a line break on desktop"
                      checked={settings.enterToSend}
                      onChange={(enterToSend) => onUpdateSettings({ enterToSend })}
                    />
                    <IosToggleRow
                      label="Compact Layout"
                      description="Fit more messages comfortably on screen at once"
                      checked={settings.compactDensity}
                      onChange={(compactDensity) => onUpdateSettings({ compactDensity })}
                    />
                  </SectionGroup>
                </div>
              )}

              {page === 'data' && (
                <SectionGroup title="Storage & Export">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="w-full flex items-center justify-between px-4 py-3.5 min-h-[58px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                        Download Your Chats
                      </p>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                        Save a backup copy of your {savedThreadsCount}{' '}
                        {savedThreadsCount === 1 ? 'conversation' : 'conversations'}
                      </p>
                    </div>
                    <Download
                      className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="w-full flex items-center justify-between px-4 py-3.5 min-h-[58px] text-left hover:bg-rose-500/10 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
                        Clear Local Chats
                      </p>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                        Start fresh with a clean slate on this device
                      </p>
                    </div>
                    <RotateCcw
                      className="w-4 h-4 text-rose-600 dark:text-rose-400"
                      aria-hidden="true"
                    />
                  </button>
                </SectionGroup>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <PromptEditorModal
        target={editorTarget}
        initialValue={editorTarget === 'about' ? savedAboutUser : savedInstructions}
        onClose={() => setEditorTarget(null)}
        onSave={(nextVal) => {
          if (editorTarget === 'about') {
            onUpdatePersonalization({ aboutUser: nextVal });
          } else if (editorTarget === 'instructions') {
            onUpdatePersonalization({ customInstructions: nextVal });
          }
        }}
      />

      <IosBottomSheet
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Clear Local Chats?"
        subtitle="This clears unsaved local conversations and resets preferences on this device."
      >
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setConfirmResetOpen(false)}
            className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-[#F3F0FA] dark:hover:bg-[#1F1A30]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onResetWorkspace();
              setConfirmResetOpen(false);
            }}
            className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium bg-rose-600 hover:bg-rose-700 text-white transition-colors"
          >
            Clear Chats
          </button>
        </div>
      </IosBottomSheet>
    </div>
  );
}
