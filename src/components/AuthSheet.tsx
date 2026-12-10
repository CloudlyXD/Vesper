import { Check } from 'lucide-react';
import { IosBottomSheet } from './IosBottomSheet';
import { VesperMark } from './WrapIcon';

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  onSignInWithGoogle: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  reason?: string;
}

export function AuthSheet({
  open,
  onClose,
  onSignInWithGoogle,
  signingIn,
  authError,
  reason,
}: AuthSheetProps) {
  return (
    <IosBottomSheet
      open={open}
      onClose={onClose}
      title="Continue to Vesper"
      subtitle={
        reason ||
        'Sign in with Google to save your chats, custom characters, and pick up on any device.'
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-white/70 dark:bg-white/[0.05] border border-white/80 dark:border-white/[0.08]">
          <VesperMark className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
              Free Plan Included
            </p>
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
              50 free monthly messages · Full Roleplay Theater · No card required
            </p>
          </div>
        </div>

        <ul className="space-y-2.5 text-xs text-[#4A4361] dark:text-[#C5BEDB]">
          {[
            'Save your conversations and Roleplay stories across devices',
            'Create custom characters and upload images in chat',
            'Keep your preferences and nickname synced automatically',
          ].map((item) => (
            <li key={item} className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
                <Check className="w-3 h-3" aria-hidden="true" />
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {authError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-200"
          >
            {authError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
          >
            Keep Browsing
          </button>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void onSignInWithGoogle()}
            className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 min-h-[44px] rounded-2xl text-sm font-semibold ios-plum-button text-white disabled:opacity-60 transition-all active:scale-[0.98]"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
            <span>{signingIn ? 'Connecting…' : 'Continue with Google'}</span>
          </button>
        </div>
      </div>
    </IosBottomSheet>
  );
}
