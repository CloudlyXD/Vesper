import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, CreditCard, Download, LogOut, RotateCcw } from 'lucide-react';
import { VESPER_BOUNCE_SPRING, scrollReveal } from '../utils/motion';
import type {
  AppSettings,
  ChatThread,
  ChatVibe,
  PersonalizationPrefs,
  ReasoningMode,
  ThemePreference,
  UserProfile,
} from '../types';
import { getPlanById } from '../utils/billing';
import { IosBottomSheet } from './IosBottomSheet';
import { IosSegmentedControl } from './IosSegmentedControl';

interface SettingsViewProps {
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

interface IosToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const SHOW_BIRTHDAY_RESET_TEST_BUTTON = true;

const BIRTHDAY_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatBirthdayDisplay(mmdd?: string): string {
  if (!mmdd) return '';
  const [m, d] = mmdd.split('-');
  const monthLabel = BIRTHDAY_MONTHS[Number(m) - 1];
  if (!monthLabel || !d) return mmdd;
  return `${monthLabel} ${Number(d)}`;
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
          className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
            canConfirm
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
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/20 dark:bg-black/35"
                onClick={() => setWarningOpen(false)}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 6 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[340px] rounded-[24px] ios-glass-composer border p-5 shadow-2xl space-y-4"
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
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

function IosToggleRow({
  label,
  description,
  checked,
  onChange,
}: IosToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5 min-h-[60px]">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
          {label}
        </p>
        <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
          {description}
        </p>
      </div>
      <motion.button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        whileTap={{ scale: 0.94 }}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] ${checked ? 'justify-end bg-[#6D28D9]' : 'justify-start bg-[#D7D2E6] dark:bg-[#2F2947]'
          }`}
      >
        <motion.span
          layout
          transition={VESPER_BOUNCE_SPRING}
          aria-hidden="true"
          className="pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm"
        />
      </motion.button>
    </div>
  );
}

export function SettingsView({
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

  const activePlan = getPlanById(profile?.planId ?? 'starter');
  const savedThreadsCount = threads.filter(
    (t) => t.messages.length > 0 || (t.messageCount ?? 0) > 0,
  ).length;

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

  return (
    <div className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-[88px] md:pt-20 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <div className="max-w-2xl mx-auto space-y-7">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
            Settings
          </h1>
          <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
            Personalize how Vesper talks to you, manage your account, and tune your experience.
          </p>
        </div>

        {/* Account & Subscription */}
        <motion.section {...scrollReveal} className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Account &amp; Plan
          </h2>
          <div className="rounded-[24px] ios-glass-card divide-y divide-black/[0.05] dark:divide-white/[0.07] overflow-hidden">
            {isSignedIn && profile ? (
              <>
                <div className="flex items-center justify-between gap-3 px-4 py-4">
                  <div className="flex items-center gap-3 min-w-0">
                    {profile.photoURL ? (
                      <img
                        src={profile.photoURL}
                        alt={profile.displayName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0 border border-white/80 dark:border-white/15"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full ios-plum-button text-white text-sm font-semibold flex items-center justify-center shrink-0">
                        {profile.displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] truncate">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5] truncate">
                        {profile.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="w-full flex items-center justify-between px-4 py-3.5 min-h-[56px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <CreditCard
                      className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                        Manage Plan &amp; Billing
                      </p>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                        {activePlan.name} · {profile.messagesUsed.toLocaleString()} /{' '}
                        {profile.messageQuota.toLocaleString()} monthly messages
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#645E78]" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
                  <div>
                    <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                      Not signed in
                    </p>
                    <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                      Sign in with Google to save your chats, custom characters, and preferences.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onRequireSignIn('Sign in with Google to save your chats and custom characters.')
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
                    <div>
                      <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                        View Plans &amp; Pricing
                      </p>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                        Compare Free, Plus, and Pro
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#645E78]" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </motion.section>

        {/* Personalization */}
        <motion.section {...scrollReveal} className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Personalization
          </h2>
          <div className="rounded-[24px] ios-glass-card overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.07]">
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

            <div className="py-3.5 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:px-4">
              <div className="px-4 sm:px-0">
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Conversation Style
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  How Veloris sounds in everyday chats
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
          </div>
        </motion.section>

        {/* Appearance & Preferences */}
        <motion.section {...scrollReveal} className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Appearance &amp; Preferences
          </h2>
          <div className="rounded-[24px] ios-glass-card overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.07]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Theme
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Switch between light and dark mode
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
                  Used when starting a brand-new chat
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
          </div>
        </motion.section>

        {/* Interaction Switches */}
        <motion.section {...scrollReveal} className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Chat Experience
          </h2>
          <div className="rounded-[24px] ios-glass-card overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.07]">
            <IosToggleRow
              label="Live Typing"
              description="Show replies smoothly word by word as they arrive"
              checked={settings.streamResponses}
              onChange={(streamResponses) => onUpdateSettings({ streamResponses })}
            />
            <IosToggleRow
              label="Press Enter to Send"
              description="Use Shift+Enter when you want a new line"
              checked={settings.enterToSend}
              onChange={(enterToSend) => onUpdateSettings({ enterToSend })}
            />
            <IosToggleRow
              label="Compact Layout"
              description="Fit more messages comfortably on screen at once"
              checked={settings.compactDensity}
              onChange={(compactDensity) => onUpdateSettings({ compactDensity })}
            />
          </div>
        </motion.section>

        {/* Data Management */}
        <motion.section {...scrollReveal} className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Your Data &amp; Privacy
          </h2>
          <div className="rounded-[24px] ios-glass-card divide-y divide-black/[0.05] dark:divide-white/[0.07] overflow-hidden">
            <button
              type="button"
              onClick={handleExport}
              className="w-full flex items-center justify-between px-4 py-3.5 min-h-[54px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
            >
              <div>
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Download Your Chats
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                  {savedThreadsCount} saved {savedThreadsCount === 1 ? 'conversation' : 'conversations'}
                </p>
              </div>
              <Download className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="w-full flex items-center justify-between px-4 py-3.5 min-h-[54px] text-left hover:bg-rose-500/10 transition-colors"
            >
              <div>
                <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
                  Clear Local Chats
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Start fresh with a clean slate on this device
                </p>
              </div>
              <RotateCcw className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            </button>
          </div>
        </motion.section>
      </div>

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
