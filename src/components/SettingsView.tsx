import { useState } from 'react';
import { ChevronRight, CreditCard, Download, LogOut, RotateCcw } from 'lucide-react';
import type {
  AppSettings,
  ChatThread,
  ReasoningMode,
  ThemePreference,
  UserProfile,
} from '../types';
import { getPlanById } from '../utils/billing';
import { IosBottomSheet } from './IosBottomSheet';
import { IosSegmentedControl } from './IosSegmentedControl';

interface SettingsViewProps {
  settings: AppSettings;
  threads: ChatThread[];
  profile: UserProfile | null;
  isSignedIn: boolean;
  onRequireSignIn: (reason?: string) => void;
  onSignOut: () => Promise<void>;
  onOpenBilling: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onResetWorkspace: () => void;
}

interface IosToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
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
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] ${checked ? 'bg-[#6D28D9]' : 'bg-[#D7D2E6] dark:bg-[#2F2947]'
          }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ${checked ? 'translate-x-5' : 'translate-x-0'
            }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  settings,
  threads,
  profile,
  isSignedIn,
  onRequireSignIn,
  onSignOut,
  onOpenBilling,
  onUpdateSettings,
  onResetWorkspace,
}: SettingsViewProps) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const activePlan = getPlanById(profile?.planId ?? 'starter');

  const handleExport = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), threads }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'vesper-conversations.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-20 md:py-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <div className="max-w-2xl mx-auto space-y-7">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
            Settings
          </h1>
          <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
            Account sync, subscription plan, appearance, and workspace preferences.
          </p>
        </div>

        {/* Account & Subscription */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Account & Subscription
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
                        Manage Billing & Plans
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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                    Not signed in
                  </p>
                  <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                    Sign in with Google to sync threads, custom wraps, and track quota.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onRequireSignIn('Sign in with Google to sync your settings and threads.')
                  }
                  className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold ios-plum-button text-white shrink-0"
                >
                  Sign in with Google
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Appearance & Default Model */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Appearance & Model
          </h2>
          <div className="rounded-[24px] ios-glass-card divide-y divide-black/[0.05] dark:divide-white/[0.07]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Theme
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Alabaster lilac light or obsidian dark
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
                  Default Reasoning
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Applied when starting a new conversation
                </p>
              </div>
              <IosSegmentedControl<ReasoningMode>
                options={[
                  { value: 'instant', label: 'Instant' },
                  { value: 'balanced', label: 'Balanced' },
                  { value: 'deep', label: 'Deep' },
                ]}
                value={settings.defaultMode}
                onChange={(defaultMode) => onUpdateSettings({ defaultMode })}
                layoutId="settings-default-mode"
                ariaLabel="Default reasoning mode"
                size="sm"
              />
            </div>
          </div>
        </section>

        {/* Interaction Switches */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Interaction
          </h2>
          <div className="rounded-[24px] ios-glass-card divide-y divide-black/[0.05] dark:divide-white/[0.07]">
            <IosToggleRow
              label="Stream Responses"
              description="Render assistant tokens live as they arrive"
              checked={settings.streamResponses}
              onChange={(streamResponses) => onUpdateSettings({ streamResponses })}
            />
            <IosToggleRow
              label="Enter Sends Message"
              description="Use Shift+Enter for a newline inside the composer"
              checked={settings.enterToSend}
              onChange={(enterToSend) => onUpdateSettings({ enterToSend })}
            />
            <IosToggleRow
              label="Compact Spacing"
              description="Tighter vertical rhythm across message feeds"
              checked={settings.compactDensity}
              onChange={(compactDensity) => onUpdateSettings({ compactDensity })}
            />
          </div>
        </section>

        {/* Data Management */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
            Workspace Data
          </h2>
          <div className="rounded-[24px] ios-glass-card divide-y divide-black/[0.05] dark:divide-white/[0.07] overflow-hidden">
            <button
              type="button"
              onClick={handleExport}
              className="w-full flex items-center justify-between px-4 py-3.5 min-h-[54px] text-left hover:bg-white/60 dark:hover:bg-white/[0.05] transition-colors"
            >
              <div>
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Export Conversations
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                  {threads.length} saved threads as JSON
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
                  Reset Sample Workspace
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Restore default threads and custom wraps
                </p>
              </div>
              <RotateCcw className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>

      <IosBottomSheet
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Reset Workspace?"
        subtitle="This clears your local threads and restores the starter examples."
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
            Reset Workspace
          </button>
        </div>
      </IosBottomSheet>
    </div>
  );
}
