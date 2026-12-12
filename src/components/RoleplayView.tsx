import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import {
  VESPER_BOUNCE_SPRING,
  VESPER_EASE,
  VESPER_SPRING,
  scrollReveal,
} from '../utils/motion';
import {
  ArrowLeft,
  BookOpen,
  Lock,
  Play,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { ChatThread, PlanId, RoleplayGenre, RoleplayStory } from '../types';
import {
  CURATED_RP_STORIES,
  ROLEPLAY_GENRES,
  RP_COVER_GRADIENTS,
  RP_TROPES_CATALOG,
} from '../data/modelsAndStories';
import { canCreateCustomWrap, getPlanById } from '../utils/billing';
import { MarkdownRenderer } from './MarkdownRenderer';

interface RoleplayViewProps {
  customCharacters: RoleplayStory[];
  rpThreads: ChatThread[];
  activeRpThread: ChatThread | null;
  planId: PlanId;
  onStartStory: (story: RoleplayStory) => void;
  onResumeRpThread: (threadId: string) => void;
  onDeleteRpThread: (threadId: string) => void;
  onExitRpThread: () => void;
  onCreateCharacter: (character: RoleplayStory) => void;
  onDeleteCharacter: (characterId: string) => void;
  onOpenBilling: () => void;
  renderRpChat: (thread: ChatThread) => React.ReactNode;
}

const StoryCard = memo(function StoryCard({
  story,
  index = 0,
  onSelect,
  onDelete,
}: {
  story: RoleplayStory;
  index?: number;
  onSelect: (story: RoleplayStory) => void;
  onDelete?: (id: string) => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [3.5, -3.5]), {
    stiffness: 340,
    damping: 26,
  });
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-3.5, 3.5]), {
    stiffness: 340,
    damping: 26,
  });

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index, 5) * 0.04,
        ease: VESPER_EASE,
      }}
      whileHover={{
        y: -4,
        boxShadow: '0 18px 36px rgba(38, 18, 92, 0.14)',
      }}
      whileTap={{ scale: 0.975 }}
      style={{
        rotateX,
        rotateY,
        transformPerspective: 900,
      }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse' || !cardRef.current) return;
        const rect = cardRef.current.getBoundingClientRect();
        mouseX.set((e.clientX - rect.left) / rect.width - 0.5);
        mouseY.set((e.clientY - rect.top) / rect.height - 0.5);
      }}
      onPointerLeave={() => {
        mouseX.set(0);
        mouseY.set(0);
      }}
      className="group relative flex flex-col rounded-[24px] bg-white/88 dark:bg-[#161224]/92 border border-black/[0.06] dark:border-white/[0.09] shadow-[0_6px_22px_rgba(24,12,60,0.055)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.42)] overflow-hidden"
    >
      {/* Cinematic Poster Header */}
      <button
        type="button"
        onClick={() => onSelect(story)}
        className="text-left flex-1 flex flex-col focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
      >
        <div
          className={`relative h-32 w-full bg-gradient-to-br ${story.gradient} p-4 flex flex-col justify-between overflow-hidden`}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-35 pointer-events-none"
            style={{
              background: `radial-gradient(circle at 88% 88%, ${story.accentHex} 0%, transparent 62%)`,
            }}
          />
          <div className="relative flex items-center gap-1.5 pr-9">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase bg-black/35 text-white/95 border border-white/15">
              {story.genre}
            </span>
            {story.isCustom && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/22 text-white border border-white/15">
                Custom
              </span>
            )}
          </div>

          <div className="relative flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/80 truncate">
                with {story.characterName}
              </p>
              <h3 className="text-sm font-semibold text-white truncate leading-snug">
                {story.title}
              </h3>
            </div>
            <span className="w-8 h-8 rounded-full bg-white/20 border border-white/25 text-white flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
            </span>
          </div>
        </div>

        {/* Story Body */}
        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
          <p className="text-xs text-[#4A4361] dark:text-[#C5BEDB] leading-relaxed line-clamp-2">
            {story.premise}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {story.tropes.slice(0, 3).map((trope) => (
              <span
                key={trope}
                className="px-2 py-0.5 rounded-lg text-[10px] font-medium bg-[#6D28D9]/8 dark:bg-[#8B5CF6]/16 text-[#5B21B6] dark:text-[#DDD6FE]"
              >
                {trope}
              </span>
            ))}
          </div>
        </div>
      </button>

      {story.isCustom && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(story.id);
          }}
          aria-label={`Delete character ${story.characterName}`}
          className="absolute top-2.5 right-2.5 min-h-[30px] min-w-[30px] flex items-center justify-center rounded-full bg-black/40 text-white/85 hover:bg-rose-600 hover:text-white transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
});

const StoryCarouselRow = memo(function StoryCarouselRow({
  title,
  subtitle,
  stories,
  leadingCard,
  onSelectStory,
  onDeleteStory,
}: {
  title: string;
  subtitle?: string;
  stories: RoleplayStory[];
  leadingCard?: React.ReactNode;
  onSelectStory: (story: RoleplayStory) => void;
  onDeleteStory?: (id: string) => void;
}) {
  if (stories.length === 0 && !leadingCard) return null;

  return (
    <motion.section {...scrollReveal} className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex gap-3.5 overflow-x-auto overscroll-x-contain pt-3 pb-4 -mt-3 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {leadingCard && (
          <div className="w-[232px] sm:w-[252px] shrink-0">
            {leadingCard}
          </div>
        )}
        {stories.map((story, idx) => (
          <div key={story.id} className="w-[244px] sm:w-[264px] shrink-0">
            <StoryCard
              story={story}
              index={idx}
              onSelect={onSelectStory}
              onDelete={onDeleteStory}
            />
          </div>
        ))}
      </div>
    </motion.section>
  );
});

export function RoleplayView({
  customCharacters,
  rpThreads,
  activeRpThread,
  planId,
  onStartStory,
  onResumeRpThread,
  onDeleteRpThread,
  onExitRpThread,
  onCreateCharacter,
  onDeleteCharacter,
  onOpenBilling,
  renderRpChat,
}: RoleplayViewProps) {
  const [genre, setGenre] = useState<RoleplayGenre>('All');
  const [search, setSearch] = useState('');
  const [featuredIdx, setFeaturedIdx] = useState(0);
  const [selectedStory, setSelectedStory] = useState<RoleplayStory | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [rpBarVisible, setRpBarVisible] = useState(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastRpScrollTopRef = useRef(0);
  const rpHideTimerRef = useRef<number | null>(null);
  const suppressWakeUntilRef = useRef(0);

  const scheduleRpBarHide = useCallback(() => {
    if (rpHideTimerRef.current !== null) {
      window.clearTimeout(rpHideTimerRef.current);
    }
    rpHideTimerRef.current = window.setTimeout(() => {
      setRpBarVisible(false);
    }, 2200);
  }, []);

  const wakeRpBar = useCallback(() => {
    if (Date.now() < suppressWakeUntilRef.current) return;
    setRpBarVisible(true);
    scheduleRpBarHide();
  }, [scheduleRpBarHide]);

  useEffect(() => {
    if (!activeRpThread?.id) return;
    lastRpScrollTopRef.current = 0;
    suppressWakeUntilRef.current = 0;
    wakeRpBar();
    return () => {
      if (rpHideTimerRef.current !== null) {
        window.clearTimeout(rpHideTimerRef.current);
      }
    };
  }, [activeRpThread?.id, wakeRpBar]);

  const handleRpChatScrollCapture = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.scrollTop !== 'number') return;
    const st = target.scrollTop;
    const prev = lastRpScrollTopRef.current;
    if (st <= 24) {
      suppressWakeUntilRef.current = 0;
      wakeRpBar();
    } else if (st > prev + 4 && st > 36) {
      suppressWakeUntilRef.current = Date.now() + 450;
      if (rpHideTimerRef.current !== null) {
        window.clearTimeout(rpHideTimerRef.current);
      }
      setRpBarVisible(false);
    } else if (st < prev - 8) {
      suppressWakeUntilRef.current = 0;
      wakeRpBar();
    }
    lastRpScrollTopRef.current = st;
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [selectedStory, createOpen]);

  // Custom Character Form State
  const [charName, setCharName] = useState('');
  const [storyTitle, setStoryTitle] = useState('');
  const [charRole, setCharRole] = useState('');
  const [charGenre, setCharGenre] = useState<Exclude<RoleplayGenre, 'All'>>('Romance');
  const [selectedTropes, setSelectedTropes] = useState<string[]>(['Slow Burn']);
  const [customTrope, setCustomTrope] = useState('');
  const [premise, setPremise] = useState('');
  const [personality, setPersonality] = useState('');
  const [userRole, setUserRole] = useState('');
  const [openingScene, setOpeningScene] = useState('');
  const [coverIdx, setCoverIdx] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  const activePlan = getPlanById(planId);
  const canAddCustom = canCreateCustomWrap(planId, customCharacters.length);
  const allStories = useMemo(
    () => [...customCharacters, ...CURATED_RP_STORIES],
    [customCharacters],
  );
  const featuredStories = useMemo(
    () => CURATED_RP_STORIES.filter((s) => s.featured),
    [],
  );
  const spotlight = featuredStories[featuredIdx % featuredStories.length] ?? CURATED_RP_STORIES[0];

  const filteredStories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStories.filter((story) => {
      if (genre !== 'All' && story.genre !== genre) return false;
      if (!q) return true;
      return (
        story.title.toLowerCase().includes(q) ||
        story.characterName.toLowerCase().includes(q) ||
        story.premise.toLowerCase().includes(q) ||
        story.tropes.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allStories, genre, search]);

  const romanceAndSlice = useMemo(
    () =>
      CURATED_RP_STORIES.filter(
        (s) => s.genre === 'Romance' || s.genre === 'Slice of Life',
      ),
    [],
  );
  const mysteryAndThriller = useMemo(
    () =>
      CURATED_RP_STORIES.filter(
        (s) => s.genre === 'Mystery & Noir' || s.genre === 'Thriller',
      ),
    [],
  );
  const fantasyAndSciFi = useMemo(
    () =>
      CURATED_RP_STORIES.filter(
        (s) => s.genre === 'Fantasy' || s.genre === 'Sci-Fi',
      ),
    [],
  );

  const toggleTrope = (trope: string) => {
    setSelectedTropes((prev) =>
      prev.includes(trope)
        ? prev.filter((t) => t !== trope)
        : prev.length < 4
          ? [...prev, trope]
          : prev,
    );
  };

  const handleAddCustomTrope = () => {
    const cleaned = customTrope.trim();
    if (!cleaned) return;
    const alreadyExists = selectedTropes.some(
      (t) => t.toLowerCase() === cleaned.toLowerCase(),
    );
    if (alreadyExists) {
      setCustomTrope('');
      return;
    }
    if (selectedTropes.length >= 4) {
      setFormError('You can pick up to 4 tropes — tap a selected trope to swap it.');
      return;
    }
    setFormError(null);
    setSelectedTropes((prev) => [...prev, cleaned]);
    setCustomTrope('');
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canAddCustom) {
      setFormError(
        `Free plan supports up to ${activePlan.customWrapLimit} custom characters. Upgrade to Plus for unlimited characters.`,
      );
      return;
    }
    if (charName.trim().length < 2) {
      setFormError('Give your character a name (at least 2 characters).');
      return;
    }
    if (personality.trim().length < 10) {
      setFormError('Describe their personality or vibe in a little more detail.');
      return;
    }

    const cover = RP_COVER_GRADIENTS[coverIdx] ?? RP_COVER_GRADIENTS[0];
    const cleanName = charName.trim();
    const cleanTitle = storyTitle.trim() || `Story with ${cleanName}`;
    const cleanOpening =
      openingScene.trim() ||
      `*${cleanName} looks up as you step closer, taking a quiet breath before speaking.*\n\n"I had a feeling you'd show up sooner or later. Where do we start?"`;

    const created: RoleplayStory = {
      id: `rp-char-${Date.now()}`,
      title: cleanTitle,
      characterName: cleanName,
      characterRole: charRole.trim() || `${charGenre} original character`,
      genre: charGenre,
      tropes: selectedTropes.length > 0 ? selectedTropes : ['Original Story'],
      premise:
        premise.trim() ||
        `An interactive ${charGenre.toLowerCase()} story starring ${cleanName}.`,
      personality: personality.trim(),
      userRole: userRole.trim() || 'Yourself / co-star in the scene',
      openingScene: cleanOpening,
      gradient: cover.gradient,
      accentHex: cover.accentHex,
      isCustom: true,
    };

    onCreateCharacter(created);
    setCharName('');
    setStoryTitle('');
    setCharRole('');
    setPremise('');
    setPersonality('');
    setUserRole('');
    setOpeningScene('');
    setSelectedTropes(['Slow Burn']);
    setFormError(null);
    setCreateOpen(false);
    setSelectedStory(created);
  };

  const showNetflixRows = genre === 'All' && !search.trim();
  const activeCover = RP_COVER_GRADIENTS[coverIdx] ?? RP_COVER_GRADIENTS[0];

  if (activeRpThread) {
    return (
      <div
        className="relative h-full min-h-0"
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') wakeRpBar();
        }}
        onTouchStart={wakeRpBar}
      >
        {/* Floating glass Back to Theater + Story Title pills (fade out on scroll down, reappear on scroll up) */}
        <div className="pointer-events-none bg-transparent border-0 shadow-none absolute top-[66px] md:top-[74px] inset-x-3 sm:inset-x-6 lg:inset-x-10 z-20 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onExitRpThread}
            tabIndex={rpBarVisible ? 0 : -1}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-2xl text-xs font-medium ios-glass border text-[#14111E] dark:text-[#F4F2FA] transition-[opacity,transform] duration-150 ease-out will-change-[opacity,transform] active:scale-[0.97] shrink-0 ${rpBarVisible
              ? 'pointer-events-auto opacity-100 translate-y-0'
              : 'pointer-events-none opacity-0 -translate-y-2'
              }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Theater</span>
          </button>

          <span
            className={`px-3.5 py-2 min-h-[36px] inline-flex items-center rounded-2xl text-xs font-medium ios-glass border text-[#14111E] dark:text-[#F4F2FA] transition-[opacity,transform] duration-150 ease-out will-change-[opacity,transform] truncate max-w-[54vw] sm:max-w-xs ${rpBarVisible
              ? 'pointer-events-auto opacity-100 translate-y-0'
              : 'pointer-events-none opacity-0 -translate-y-2'
              }`}
          >
            <span className="truncate">{activeRpThread.title}</span>
          </span>
        </div>

        <div
          onScrollCapture={handleRpChatScrollCapture}
          className="h-full min-h-0"
        >
          {renderRpChat(activeRpThread)}
        </div>
      </div>
    );
  }

  if (selectedStory) {
    return (
      <div
        ref={scrollRef}
        className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-[72px] md:pt-20 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] md:pb-12"
      >
        <div className="max-w-5xl mx-auto space-y-4">
          {/* Independent Top Action Bar */}
          <div className="flex items-center justify-between gap-3">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={VESPER_BOUNCE_SPRING}
              onClick={() => setSelectedStory(null)}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-2xl text-xs sm:text-sm font-medium ios-glass-card text-[#14111E] dark:text-[#F4F2FA] hover:bg-white/85 dark:hover:bg-white/[0.08]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Stories</span>
            </motion.button>

            {selectedStory.isCustom && (
              <button
                type="button"
                onClick={() => {
                  const id = selectedStory.id;
                  setSelectedStory(null);
                  onDeleteCharacter(id);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-2xl text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/15 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete Character</span>
              </button>
            )}
          </div>

          {/* Cinematic Hero Banner */}
          <section
            className={`relative rounded-[30px] bg-gradient-to-br ${selectedStory.gradient} p-6 sm:p-9 text-white overflow-hidden shadow-[0_22px_54px_rgba(24,12,60,0.24)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.58)]`}
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-35 pointer-events-none"
              style={{
                background: `radial-gradient(circle at 86% 14%, ${selectedStory.accentHex} 0%, transparent 55%)`,
              }}
            />
            <div className="relative space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-black/35 border border-white/15">
                    {selectedStory.genre}
                  </span>
                  {selectedStory.tropes.map((trope) => (
                    <span
                      key={trope}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/16 backdrop-blur-sm border border-white/15"
                    >
                      {trope}
                    </span>
                  ))}
                </div>
                <div className="w-12 h-12 rounded-2xl bg-white/18 backdrop-blur-md border border-white/25 flex items-center justify-center text-lg font-bold shrink-0">
                  {selectedStory.characterName.slice(0, 1).toUpperCase()}
                </div>
              </div>

              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs sm:text-sm font-medium text-white/80">
                  Starring {selectedStory.characterName} · {selectedStory.characterRole}
                </p>
                <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance]">
                  {selectedStory.title}
                </h1>
              </div>

              <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-2xl">
                {selectedStory.premise}
              </p>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onStartStory(selectedStory)}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-2xl text-sm font-semibold bg-white text-[#14111E] hover:bg-white/90 transition-all active:scale-[0.98]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Enter Story</span>
                </button>
              </div>
            </div>
          </section>

          {/* Editorial Two-Column Story Dossier */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Character & Your Role */}
            <aside className="lg:col-span-5 rounded-[26px] ios-glass-card p-5 sm:p-6 space-y-5">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#C4B5FD]">
                  Character Voice
                </span>
                <h2 className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  {selectedStory.characterName}
                </h2>
                <p className="text-xs sm:text-sm text-[#4A4361] dark:text-[#C5BEDB] leading-relaxed">
                  {selectedStory.personality}
                </p>
              </div>

              <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#645E78] dark:text-[#9E97B5]">
                  Your Role in This Story
                </span>
                <p className="text-xs sm:text-sm font-medium text-[#14111E] dark:text-[#F4F2FA] leading-relaxed">
                  {selectedStory.userRole}
                </p>
              </div>
            </aside>

            {/* Opening Scene Script */}
            <section className="lg:col-span-7 rounded-[26px] ios-glass-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#C4B5FD]">
                  Opening Scene · Act I
                </span>
                <span className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  {selectedStory.characterName}
                </span>
              </div>

              <MarkdownRenderer content={selectedStory.openingScene} />

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onStartStory(selectedStory)}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-2xl text-sm font-semibold ios-plum-button text-white transition-all active:scale-[0.98]"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Reply &amp; Begin Story</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  if (createOpen) {
    const previewStory: RoleplayStory = {
      id: 'preview',
      title: storyTitle.trim() || 'Untitled Story',
      characterName: charName.trim() || 'Your Character',
      characterRole: charRole.trim() || `${charGenre} original character`,
      genre: charGenre,
      tropes: selectedTropes.length > 0 ? selectedTropes : ['Original Story'],
      premise:
        premise.trim() ||
        `An interactive ${charGenre.toLowerCase()} story starring ${charName.trim() || 'your new character'}.`,
      personality: personality.trim(),
      userRole: userRole.trim() || 'Co-star in the scene',
      openingScene: openingScene.trim(),
      gradient: activeCover.gradient,
      accentHex: activeCover.accentHex,
      isCustom: true,
    };

    return (
      <div
        ref={scrollRef}
        className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-[72px] md:pt-20 pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))] md:pb-12"
      >
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-3">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={VESPER_BOUNCE_SPRING}
              onClick={() => {
                setCreateOpen(false);
                setFormError(null);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-2xl text-xs sm:text-sm font-medium ios-glass-card text-[#14111E] dark:text-[#F4F2FA] hover:bg-white/85 dark:hover:bg-white/[0.08]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Stories</span>
            </motion.button>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
              Character Studio
            </h1>
            <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
              Craft an original character, pick your tropes, and stage their opening scene.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Live Poster Card Preview */}
            <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-2.5">
              <span className="block text-xs font-medium text-[#645E78] dark:text-[#9E97B5] px-1">
                Live Card Preview
              </span>
              <StoryCard story={previewStory} onSelect={() => { }} />
            </aside>

            {/* Independent Form Surface */}
            <form
              onSubmit={handleCreateSubmit}
              className="lg:col-span-8 rounded-[28px] ios-glass-card p-5 sm:p-6 space-y-5"
            >
              {formError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-200"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="rp-char-name"
                    className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                  >
                    Character Name
                  </label>
                  <input
                    id="rp-char-name"
                    type="text"
                    value={charName}
                    onChange={(e) => setCharName(e.target.value)}
                    placeholder="e.g. Elena Rostova"
                    className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="rp-story-title"
                    className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                  >
                    Story Title
                  </label>
                  <input
                    id="rp-story-title"
                    type="text"
                    value={storyTitle}
                    onChange={(e) => setStoryTitle(e.target.value)}
                    placeholder="e.g. Encore After Midnight"
                    className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rp-char-role"
                  className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                >
                  Who are they?
                </label>
                <input
                  id="rp-char-role"
                  type="text"
                  value={charRole}
                  onChange={(e) => setCharRole(e.target.value)}
                  placeholder="e.g. Rival concert violinist hiding a secret"
                  className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <span className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]">
                  Genre &amp; Poster Mood
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ROLEPLAY_GENRES.filter((g): g is Exclude<RoleplayGenre, 'All'> => g !== 'All').map(
                    (g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setCharGenre(g)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${charGenre === g
                          ? 'ios-plum-button text-white'
                          : 'bg-black/[0.045] dark:bg-white/[0.07] text-[#4A4361] dark:text-[#C5BEDB]'
                          }`}
                      >
                        {g}
                      </button>
                    ),
                  )}
                </div>
                <div className="flex items-center gap-2.5 pt-1">
                  {RP_COVER_GRADIENTS.map((c, idx) => (
                    <button
                      key={c.label}
                      type="button"
                      aria-label={c.label}
                      title={c.label}
                      onClick={() => setCoverIdx(idx)}
                      className={`w-8 h-8 rounded-full bg-gradient-to-br ${c.gradient} transition-transform ${coverIdx === idx
                        ? 'ring-2 ring-offset-2 ring-[#6D28D9] dark:ring-[#A78BFA] scale-110'
                        : 'opacity-80 hover:opacity-100'
                        }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]">
                    Tropes ({selectedTropes.length}/4)
                  </span>
                  {selectedTropes.length >= 4 && (
                    <span className="text-[11px] text-[#645E78] dark:text-[#9E97B5]">
                      Tap any selected trope to remove
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...RP_TROPES_CATALOG,
                    ...selectedTropes.filter((t) => !RP_TROPES_CATALOG.includes(t)),
                  ].map((trope) => {
                    const picked = selectedTropes.includes(trope);
                    return (
                      <button
                        key={trope}
                        type="button"
                        onClick={() => toggleTrope(trope)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${picked
                          ? 'bg-[#6D28D9]/15 dark:bg-[#8B5CF6]/25 text-[#5B21B6] dark:text-[#DDD6FE] ring-1 ring-[#6D28D9]/40'
                          : 'bg-black/[0.045] dark:bg-white/[0.06] text-[#645E78] dark:text-[#9E97B5]'
                          }`}
                      >
                        {trope}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customTrope}
                    onChange={(e) => setCustomTrope(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomTrope();
                      }
                    }}
                    placeholder="Add custom trope…"
                    className="flex-1 h-9 px-3 rounded-xl text-xs bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomTrope}
                    className="px-3.5 h-9 rounded-xl text-xs font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE]"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rp-personality"
                  className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                >
                  Personality &amp; Backstory
                </label>
                <textarea
                  id="rp-personality"
                  rows={3}
                  value={personality}
                  onChange={(e) => setPersonality(e.target.value)}
                  placeholder="How do they speak, think, and react under pressure?"
                  className="w-full p-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="rp-premise"
                    className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                  >
                    Story Premise (optional)
                  </label>
                  <input
                    id="rp-premise"
                    type="text"
                    value={premise}
                    onChange={(e) => setPremise(e.target.value)}
                    placeholder="Where and how do you meet?"
                    className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="rp-user-role"
                    className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                  >
                    Your Role (optional)
                  </label>
                  <input
                    id="rp-user-role"
                    type="text"
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value)}
                    placeholder="e.g. Childhood friend returning home"
                    className="w-full h-11 px-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rp-opening"
                  className="block text-xs font-medium text-[#4A4361] dark:text-[#C5BEDB]"
                >
                  Opening Scene / First Message (optional)
                </label>
                <textarea
                  id="rp-opening"
                  rows={3}
                  value={openingScene}
                  onChange={(e) => setOpeningScene(e.target.value)}
                  placeholder="Write what they say or do when the scene begins…"
                  className="w-full p-3.5 rounded-xl text-sm bg-white/60 dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] text-[#14111E] dark:text-[#F4F2FA] focus:border-[#6D28D9] focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setFormError(null);
                  }}
                  className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 min-h-[44px] rounded-2xl text-sm font-semibold ios-plum-button text-white active:scale-[0.98]"
                >
                  Create &amp; Preview
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-[84px] md:pt-20 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10"
    >
      <div className="max-w-6xl mx-auto space-y-7">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
              Roleplay Theater
            </h1>
            <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
              Pick a story, choose your tropes, or build your own character to step inside.
            </p>
          </div>

          {canAddCustom ? (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-2xl text-sm font-medium ios-plum-button text-white transition-all whitespace-nowrap shrink-0 active:scale-[0.97]"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>Create Character</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenBilling}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-2xl text-sm font-medium bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE] whitespace-nowrap shrink-0"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>Unlock Unlimited Characters</span>
            </button>
          )}
        </div>

        {/* Netflix-Style Featured Hero Spotlight */}
        {showNetflixRows && spotlight && (
          <section
            aria-label="Featured story"
            className={`relative rounded-[30px] bg-gradient-to-br ${spotlight.gradient} p-5 sm:p-8 text-white overflow-hidden shadow-[0_18px_46px_rgba(24,12,60,0.2)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)]`}
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-30 pointer-events-none"
              style={{
                background: `radial-gradient(circle at 86% 14%, ${spotlight.accentHex} 0%, transparent 55%)`,
              }}
            />
            <div className="relative max-w-2xl space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/18 border border-white/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-white" aria-hidden="true" />
                  <span>Featured Story</span>
                </span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-black/30 text-white/90">
                  {spotlight.genre}
                </span>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs sm:text-sm font-medium text-white/80">
                  Starring {spotlight.characterName} · {spotlight.characterRole}
                </p>
                <h2 className="text-2xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance]">
                  {spotlight.title}
                </h2>
              </div>

              <p className="text-sm sm:text-[15px] text-white/85 leading-relaxed line-clamp-3">
                {spotlight.premise}
              </p>

              <div className="flex flex-wrap gap-1.5">
                {spotlight.tropes.map((trope) => (
                  <span
                    key={trope}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-medium bg-white/14 border border-white/15 text-white/95"
                  >
                    {trope}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onStartStory(spotlight)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-2xl text-sm font-semibold bg-white text-[#14111E] hover:bg-white/90 transition-all active:scale-[0.97]"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Enter Story</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStory(spotlight)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium bg-white/15 hover:bg-white/22 border border-white/20 text-white transition-all"
                  >
                    <BookOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Preview Scene</span>
                  </button>
                </div>

                {/* Spotlight Switcher Dots */}
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Featured stories">
                  {featuredStories.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === featuredIdx % featuredStories.length}
                      aria-label={`Show ${item.title}`}
                      onClick={() => setFeaturedIdx(idx)}
                      className={`h-2 rounded-full transition-all ${idx === featuredIdx % featuredStories.length
                        ? 'w-6 bg-white'
                        : 'w-2 bg-white/40 hover:bg-white/70'
                        }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Genre Filter Pills + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {ROLEPLAY_GENRES.map((g) => {
              const active = genre === g;
              return (
                <motion.button
                  key={g}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={VESPER_BOUNCE_SPRING}
                  onClick={() => setGenre(g)}
                  className={`relative px-3.5 py-2 min-h-[36px] rounded-full text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${active
                    ? 'text-white'
                    : 'bg-white/80 dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-[#4A4361] dark:text-[#C5BEDB] hover:bg-white dark:hover:bg-white/[0.1]'
                    }`}
                >
                  {active && (
                    <motion.span
                      layoutId="rp-genre-pill"
                      transition={VESPER_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full ios-plum-button shadow-[0_4px_14px_rgba(109,40,217,0.28)]"
                    />
                  )}
                  <span className="relative z-10">{g}</span>
                </motion.button>
              );
            })}
          </div>

          <label className="relative block w-full md:w-64 shrink-0">
            <span className="sr-only">Search stories and tropes</span>
            <Search
              className="w-3.5 h-3.5 text-[#645E78] dark:text-[#9E97B5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search stories, tropes, characters"
              className="w-full h-10 pl-9 pr-3.5 rounded-2xl text-xs bg-white/80 dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-[#14111E] dark:text-[#F4F2FA] placeholder:text-[#645E78] dark:placeholder:text-[#9E97B5] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30"
            />
          </label>
        </div>

        {/* Netflix Horizontal Carousels OR Filtered Grid */}
        {showNetflixRows ? (
          <div className="space-y-8">
            {rpThreads.length > 0 && (
              <section className="space-y-3">
                <div>
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
                    Continue Playing
                  </h2>
                  <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                    Your active Roleplay stories — pick up right where you left off
                  </p>
                </div>
                <div className="flex gap-3.5 overflow-x-auto overscroll-x-contain pt-3 pb-4 -mt-3 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {rpThreads.map((rp) => {
                    const story = allStories.find(
                      (s) => s.id === (rp.storyId ?? rp.wrapId),
                    );
                    const lastMsg = rp.messages[rp.messages.length - 1];
                    const msgCount =
                      rp.messages.length > 0 ? rp.messages.length : (rp.messageCount ?? 0);
                    return (
                      <div
                        key={rp.id}
                        className="group relative w-[244px] sm:w-[264px] shrink-0 flex flex-col rounded-[24px] bg-white/88 dark:bg-[#161224]/92 border border-black/[0.06] dark:border-white/[0.09] shadow-[0_6px_22px_rgba(24,12,60,0.055)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.42)] overflow-hidden transition-transform duration-150 hover:-translate-y-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => onResumeRpThread(rp.id)}
                          className="text-left flex-1 flex flex-col focus-visible:outline-2 focus-visible:outline-[#6D28D9]"
                        >
                          <div
                            className={`relative h-24 w-full bg-gradient-to-br ${story?.gradient ?? 'from-[#3B1764] via-[#6D28D9] to-[#1E1035]'
                              } p-3.5 flex flex-col justify-between overflow-hidden`}
                          >
                            <div className="flex items-center justify-between gap-2 pr-9">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-black/35 text-white/95 border border-white/15">
                                {story?.genre ?? 'Story'}
                              </span>
                              <span className="text-[10px] font-medium text-white/80 tabular-nums">
                                {msgCount} msg
                              </span>
                            </div>
                            <div className="flex items-end justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-medium text-white/80 truncate">
                                  {story ? `with ${story.characterName}` : 'Roleplay'}
                                </p>
                                <h3 className="text-sm font-semibold text-white truncate">
                                  {rp.title}
                                </h3>
                              </div>
                              <span className="w-7 h-7 rounded-full bg-white/20 border border-white/25 text-white flex items-center justify-center shrink-0">
                                <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                              </span>
                            </div>
                          </div>
                          <div className="p-3.5">
                            <p className="text-xs text-[#4A4361] dark:text-[#C5BEDB] line-clamp-2 leading-relaxed">
                              {lastMsg?.text || story?.premise || 'Continue your story…'}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteRpThread(rp.id);
                          }}
                          aria-label={`Delete story ${rp.title}`}
                          className="absolute top-2.5 right-2.5 min-h-[28px] min-w-[28px] flex items-center justify-center rounded-full bg-black/40 text-white/85 hover:bg-rose-600 hover:text-white transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <StoryCarouselRow
              title="Your Custom Characters"
              subtitle="Original characters you built — jump back in anytime"
              stories={customCharacters}
              leadingCard={
                <button
                  type="button"
                  onClick={() => {
                    if (!canAddCustom) {
                      onOpenBilling();
                      return;
                    }
                    setFormError(null);
                    setCreateOpen(true);
                  }}
                  className="w-full h-full min-h-[218px] rounded-[24px] border border-dashed border-[#6D28D9]/35 dark:border-[#A78BFA]/35 bg-[#6D28D9]/[0.04] dark:bg-[#8B5CF6]/[0.07] hover:bg-[#6D28D9]/[0.08] dark:hover:bg-[#8B5CF6]/[0.12] p-5 flex flex-col items-center justify-center text-center gap-2.5 transition-all active:scale-[0.98]"
                >
                  <span className="w-11 h-11 rounded-2xl bg-[#6D28D9]/12 dark:bg-[#8B5CF6]/20 text-[#6D28D9] dark:text-[#DDD6FE] flex items-center justify-center">
                    <Plus className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                    New Character
                  </span>
                  <span className="text-xs text-[#645E78] dark:text-[#9E97B5] leading-relaxed">
                    Design a personality, pick tropes, and write the opening scene
                  </span>
                </button>
              }
              onSelectStory={setSelectedStory}
              onDeleteStory={onDeleteCharacter}
            />

            <StoryCarouselRow
              title="Romance & Slow Burn"
              subtitle="Rainy cafés, second chances, and unspoken tension"
              stories={romanceAndSlice}
              onSelectStory={setSelectedStory}
            />

            <StoryCarouselRow
              title="Mystery, Noir & High-Stakes Heists"
              subtitle="Alibis, double-crosses, and midnight confessions"
              stories={mysteryAndThriller}
              onSelectStory={setSelectedStory}
            />

            <StoryCarouselRow
              title="Fantasy & Sci-Fi Worlds"
              subtitle="Royal coups, time loops, and uncharted worlds"
              stories={fantasyAndSciFi}
              onSelectStory={setSelectedStory}
            />
          </div>
        ) : filteredStories.length === 0 ? (
          <div className="rounded-[28px] ios-glass-card p-10 text-center space-y-3">
            <p className="text-base font-semibold text-[#14111E] dark:text-[#F4F2FA]">
              No matching stories yet
            </p>
            <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
              Try another genre or create your own original character.
            </p>
            <button
              type="button"
              onClick={() => {
                setGenre('All');
                setSearch('');
              }}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 text-[#5B21B6] dark:text-[#DDD6FE]"
            >
              Show all stories
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStories.map((story, idx) => (
              <StoryCard
                key={story.id}
                story={story}
                index={idx}
                onSelect={setSelectedStory}
                onDelete={story.isCustom ? onDeleteCharacter : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
