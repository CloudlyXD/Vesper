import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Gift, Lock, Unlock, X } from 'lucide-react';
import type { BirthdayReward } from '../types';
import { VESPER_BOUNCE_SPRING, VESPER_EASE } from '../utils/motion';

const ENABLE_BIRTHDAY_CARD_TILT = false;

interface BirthdayGiftBoxProps {
  nickname?: string;
  reward?: BirthdayReward | null;
  onClaimReward: (reward: BirthdayReward) => void;
}

function buildBirthdayReward(): BirthdayReward {
  const now = Date.now();
  const year = new Date(now).getFullYear();
  const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
  const variant = Math.random() < 0.5 ? 'boost_pack' : 'founders_pass';

  if (variant === 'boost_pack') {
    return {
      year,
      variant,
      claimedAt: now,
      expiresAt,
      bonusCredits: 25,
      deepPassesRemaining: 5,
      earlyAccess: true,
    };
  }

  return {
    year,
    variant,
    claimedAt: now,
    expiresAt,
    bonusCredits: 10,
    deepPassesRemaining: 5,
    discountPercent: 50,
    promoCode: 'VESPER-BDAY50',
    earlyAccess: true,
  };
}

export function BirthdayGiftBox({ nickname, reward, onClaimReward }: BirthdayGiftBoxProps) {
  const currentYear = new Date().getFullYear();
  const activeClaimed =
    reward && reward.year === currentYear && Date.now() < reward.expiresAt ? reward : null;

  const [taps, setTaps] = useState(0);
  const [charge, setCharge] = useState(0);
  const [tiltDir, setTiltDir] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [aiWish, setAiWish] = useState<string | null>(null);
  const [wishLoading, setWishLoading] = useState(false);

  const unlockedRef = useRef(false);

  useEffect(() => {
    if (!modalOpen) return;
    let cancelled = false;
    setWishLoading(true);
    setAiWish(null);
    void fetch('/api/birthday-wish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { wish?: string } | null) => {
        if (cancelled) return;
        if (data?.wish) {
          setAiWish(data.wish);
        } else {
          setAiWish(
            `Happy Birthday${nickname ? `, ${nickname}` : ''}! Wishing you a year full of sharp ideas, effortless breakthroughs, and moments worth remembering. Vesper is glad to be in your corner for whatever you build next.`,
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setAiWish(
          `Happy Birthday${nickname ? `, ${nickname}` : ''}! Wishing you a year full of sharp ideas, effortless breakthroughs, and moments worth remembering. Vesper is glad to be in your corner for whatever you build next.`,
        );
      })
      .finally(() => {
        if (!cancelled) setWishLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modalOpen, nickname]);

  useEffect(() => {
    if (!activeClaimed) {
      unlockedRef.current = false;
      setTaps(0);
      setCharge(0);
    }
  }, [activeClaimed]);

  // Frost creeps back over the secret if the user stops tapping before 100%
  useEffect(() => {
    if (activeClaimed || charge <= 0 || unlockedRef.current) return;
    const timer = window.setInterval(() => {
      setCharge((prev) => {
        const next = Math.max(0, prev - 2.4);
        if (next === 0) setTaps(0);
        return next;
      });
    }, 85);
    return () => window.clearInterval(timer);
  }, [activeClaimed, charge]);

  const handleVaultTap = () => {
    if (activeClaimed || unlockedRef.current) return;

    const nextTaps = taps + 1;
    const nextCharge = Math.min(100, charge + 14);
    setTaps(nextTaps);
    setCharge(nextCharge);
    setTiltDir((d) => -d);

    if (nextCharge >= 100) {
      unlockedRef.current = true;
      onClaimReward(buildBirthdayReward());
      setModalOpen(true);
    }
  };

  if (activeClaimed && !modalOpen) {
    return null;
  }

  // Progressive frost unblur as charge climbs 0 -> 100%
  const veilBlurPx = Math.max(2, 12 - (charge / 100) * 10);
  const ringRadius = 21;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - charge / 100);

  return (
    <div className="relative w-full max-w-[360px] mx-auto">
      <AnimatePresence mode="wait">
        {!activeClaimed ? (
          <motion.button
            key="sealed-birthday-vault"
            type="button"
            onClick={handleVaultTap}
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.985 }}
            transition={VESPER_BOUNCE_SPRING}
            className="group relative w-full h-[124px] rounded-[26px] ios-glass border overflow-hidden cursor-pointer select-none shadow-[0_18px_45px_rgba(88,28,135,0.16)] dark:shadow-[0_22px_50px_rgba(0,0,0,0.58)] text-left"
          >

            {/* Hidden foil gift card silhouettes blurred progressively beneath frost */}
            <div
              aria-hidden="true"
              style={{
                filter: `blur(${veilBlurPx.toFixed(1)}px)`,
                transition: 'filter 90ms linear',
              }}
              className="absolute inset-0 p-4 flex flex-col justify-between pointer-events-none"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-28 rounded-full bg-gradient-to-r from-[#8B5CF6]/55 to-[#EC4899]/55" />
                <div className="h-4 w-14 rounded-full bg-[#FBBF24]/50" />
              </div>
              <div className="space-y-1.5">
                <div className="h-3 w-44 rounded-full bg-[#14111E]/20 dark:bg-white/25" />
                <div className="flex gap-2">
                  <div className="h-5 w-24 rounded-lg bg-[#6D28D9]/40" />
                  <div className="h-5 w-28 rounded-lg bg-[#06B6D4]/35" />
                </div>
              </div>
            </div>

            {/* Subtle diagonal specular light sweep across sealed glass */}
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-120%', '220%'] }}
              transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 1.8, ease: VESPER_EASE }}
              className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent -skew-x-12"
            />

            {/* Centered Lock / Orbital Progress Seal */}
            <div className="relative z-10 h-full px-5 flex items-center justify-center gap-3.5">
              <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                  <defs>
                    <linearGradient id="vesper-bday-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#8B5CF6" />
                      <stop offset="50%" stopColor="#EC4899" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="24"
                    cy="24"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className="text-black/[0.08] dark:text-white/[0.12]"
                  />
                  <motion.circle
                    cx="24"
                    cy="24"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#vesper-bday-ring)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    animate={{ strokeDashoffset: ringDashOffset }}
                    transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                  />
                </svg>
                <span className="absolute inset-1.5 rounded-full bg-white/80 dark:bg-[#1E1930]/90 border border-black/[0.06] dark:border-white/[0.1] flex items-center justify-center text-[#5B21B6] dark:text-[#DDD6FE] shadow-sm">
                  {charge >= 80 ? (
                    <Unlock className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                </span>
              </div>

              <div className="min-w-0 text-left">
                <AnimatePresence mode="wait" initial={false}>
                  {taps === 0 ? (
                    <motion.div
                      key="vault-idle"
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.16, ease: VESPER_EASE }}
                    >
                      <p className="text-sm font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
                        Tap to unlock
                      </p>
                      <p className="text-[11px] text-[#645E78] dark:text-[#A39CB9]">
                        Something was left behind
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="vault-charging"
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.16, ease: VESPER_EASE }}
                    >
                      <p className="text-sm font-semibold tracking-tight text-[#6D28D9] dark:text-[#DDD6FE]">
                        Tap faster to unlock!
                      </p>
                      <p className="text-[11px] font-mono font-medium text-[#645E78] dark:text-[#A39CB9] tabular-nums">
                        {Math.round(charge)}% unsealed
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.button>
        ) : null}
      </AnimatePresence>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {modalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setModalOpen(false)}
                className="fixed inset-0 z-[85] flex flex-col items-center justify-center gap-3 p-3 sm:p-4 bg-black/45 dark:bg-black/60 backdrop-blur-[3px] overflow-y-auto"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 8 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={(e) => e.stopPropagation()}
                  className="relative isolate w-full max-w-[444px] max-h-[calc(100dvh-5.5rem)] rounded-[28px] shadow-2xl"
                >
                  {/* Exact Vesper input-box prism rainbow border strictly on outer edge */}
                  <span
                    aria-hidden="true"
                    style={{ animationDuration: '4.2s' }}
                    className="vesper-prism-ring !m-0 !-inset-[2px] !rounded-[30px]"
                  />

                  <div className="relative z-10 w-full h-full max-h-[calc(100dvh-5.5rem)] flex flex-col rounded-[28px] bg-white/96 dark:bg-[#191528]/96 backdrop-blur-2xl p-5 sm:p-6 text-left overflow-hidden">

                  <div className="relative z-10 shrink-0 pb-3">
                    <h2 className="text-lg font-semibold text-[#14111E] dark:text-[#F4F2FA] tracking-tight">
                      Happy Birthday{nickname ? `, ${nickname}` : ''}!
                    </h2>
                  </div>

                  {/* Scrollable wish + gifts body */}
                  <div className="relative z-10 min-h-0 flex-1 overflow-y-auto vesper-scroll space-y-4 pr-1">
                    {/* Live AI-generated birthday wish */}
                    {wishLoading ? (
                      <div className="space-y-2.5 py-1 animate-pulse" aria-label="Writing birthday wish">
                        <div className="h-3.5 w-full rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
                        <div className="h-3.5 w-[92%] rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
                        <div className="h-3.5 w-[78%] rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
                        <div className="h-3.5 w-[88%] rounded-full bg-black/[0.08] dark:bg-white/[0.1] mt-3" />
                        <div className="h-3.5 w-[64%] rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
                      </div>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, ease: VESPER_EASE }}
                        className="space-y-3 text-[13.5px] leading-relaxed text-[#352F4B] dark:text-[#D9D4EA] whitespace-pre-line"
                      >
                        {aiWish}
                      </motion.div>
                    )}

                    {/* Divider + Unlocked Gifts */}
                    <div className="border-t border-black/[0.08] dark:border-white/[0.1] pt-4 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#645E78] dark:text-[#9E97B5]">
                        <Gift className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#C4B5FD]" aria-hidden="true" />
                        <span>Unlocked Gifts</span>
                      </div>

                      <div className="space-y-2">
                        <div className="rounded-2xl px-3.5 py-2.5 bg-black/[0.035] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.07]">
                          <p className="text-xs font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                            Free Debate Mode ×5
                          </p>
                          <p className="text-[11px] text-[#645E78] dark:text-[#A39CB9] mt-0.5">
                            5 free Debate Mode sessions ready whenever you want to stress-test ideas.
                          </p>
                        </div>

                        <div className="rounded-2xl px-3.5 py-2.5 bg-black/[0.035] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.07]">
                          <p className="text-xs font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                            Early Access
                          </p>
                          <p className="text-[11px] text-[#645E78] dark:text-[#A39CB9] mt-0.5">
                            Early access to future exclusive features — you will be notified when it arrives.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                  </div>
                </motion.div>

                {/* Floating frosted Close button outside the card */}
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() => setModalOpen(false)}
                  className="mx-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full ios-glass-composer border text-xs font-medium text-[#14111E] dark:text-[#F4F2FA] shadow-lg shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Close</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
