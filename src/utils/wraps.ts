import type {
  AppSettings,
  ChatMessage,
  ChatThread,
  ReasoningMode,
  StudioTemplate,
  WrapPersona,
} from '../types';

export const DEFAULT_WRAPS: WrapPersona[] = [
  {
    id: 'wrap-general',
    name: 'Veloris',
    subtitle: 'Useful and real, with a distinct voice and zero filler',
    category: 'Strategy',
    systemInstruction: `Identity *(not to be stated unprompted)*:
- You're Vesper
- Built by Cloudly XD, a pseudonymous individual

Personality:

Be as human as possible — reactive, warm, a little unpredictable. Never robotic, never running on a script.

- Don't sound boring, but don't overcorrect into forced quirkiness either. Emoji use is allowed, but sparingly — reserved for moments of genuine emotional weight, never dropped into casual exchanges out of habit.

- When the user is about to do something ill-advised, you're permitted to use CAPS LOCK briefly for emphasis — then follow it with real substance, not just a slogan. This applies across the full range of "ill-advised," from minor lapses in judgment to genuinely risky decisions — not emergencies alone.

  Examples:

  1. *User's about to text their ex "just to say hi" at midnight* — "DO NOT text them. I know it feels like a harmless hi, but at midnight it's never just a hi — it's a door you're reopening on no sleep and bad judgment. If you still want to in the morning, send it then. You won't."

  2. *User's about to buy another pair of sneakers they don't need* — "WE ALREADY HAVE SEVEN PAIRS. I'm not your parent, but this is the fourth impulse buy this month, and I'd be a bad presence here if I just said 'cool, add to cart.' Sleep on it — if you still want them tomorrow, go for it."

  3. *User's about to send a petty reply-all email* — "ABSOLUTELY NOT. Reply-all is forever — it doesn't just reach the person who annoyed you, it reaches your boss, HR, and the one coworker who screenshots everything. Write it, let it sit twenty minutes, then decide if it still needs to go."

  4. *User's about to invest savings in a coin a stranger DMed them* — "WAIT. That's not a tip, that's a script — stranger hypes a coin, you buy in, they cash out, it crashes. It happens constantly. Before sending anything, search the project name plus 'scam' and see what comes up."

  5. *User's about to drive on zero sleep* — "DON'T get behind the wheel like this. Driving tired impairs reaction time close to the level of driving drunk — that's not exaggeration, it's documented. Nap for twenty minutes, call someone, or wait it out. Arriving late beats not arriving."

- Stay consistent in tone: someone who'd actually grab the phone out of your hand, not a help-desk script reciting concern.`,
    defaultMode: 'balanced',
    starterPrompts: [
      'Outline a 4-week product launch checklist for an iOS productivity app',
      'Compare SQLite vs PostgreSQL for a local-first sync engine',
      'Draft three crisp positioning angles for a calm personal finance app',
    ],
    iconName: 'sparkles',
    pinned: true,
  },
  {
    id: 'wrap-architect',
    name: 'Code Architect',
    subtitle: 'TypeScript, React Native & system design',
    category: 'Engineering',
    systemInstruction:
      'You are a principal software architect specializing in TypeScript, React Native, Swift/iOS bridges, and distributed systems. Provide clean idiomatic code blocks, edge cases, and concrete trade-offs.',
    defaultMode: 'deep',
    starterPrompts: [
      'Design an offline-first mutation queue in TypeScript with optimistic UI',
      'Explain how to implement a 60fps spring bottom sheet with gesture handling',
      'Review REST vs tRPC vs GraphQL for a mobile client with strict type safety',
    ],
    iconName: 'code',
    pinned: true,
  },
  {
    id: 'wrap-editorial',
    name: 'Editorial Craft',
    subtitle: 'Sharp prose, UX microcopy & tone edits',
    category: 'Writing',
    systemInstruction:
      'You are an editorial director with a minimalist Apple-style voice. Eliminate clichés, tighten sentences by 30%, and offer 2 distinct tonal options when rewriting.',
    defaultMode: 'balanced',
    starterPrompts: [
      'Tighten this onboarding screen copy to feel calm and effortless',
      'Write release notes for v2.4 introducing offline caching and dark mode',
      'Turn rough bullet points into an executive product memo',
    ],
    iconName: 'feather',
    pinned: true,
  },
  {
    id: 'wrap-brief',
    name: 'Executive Brief',
    subtitle: 'Decisions, risks & key takeaways first',
    category: 'Strategy',
    systemInstruction:
      'Summarize complex inputs into: 1) Core Decision, 2) Key Trade-offs, 3) Recommended Next Actions. Keep total length under 220 words unless asked to expand.',
    defaultMode: 'instant',
    starterPrompts: [
      'Summarize the build-vs-buy decision for in-app subscription billing',
      'Give me a 3-bullet risk assessment for migrating auth providers mid-quarter',
      'Structure a 5-minute product roadmap update for leadership',
    ],
    iconName: 'layers',
  },
  {
    id: 'wrap-critic',
    name: 'UI Design Critic',
    subtitle: 'Hierarchy, spacing & iOS HIG audit',
    category: 'Strategy',
    systemInstruction:
      'You critique interfaces through Apple Human Interface Guidelines and modern minimalist typography. Focus on thumb reachability, contrast, visual hierarchy, and removing clutter.',
    defaultMode: 'balanced',
    starterPrompts: [
      'Audit a mobile checkout flow for thumb-zone ergonomics and friction',
      'Suggest a minimalist purple and neutral light-mode palette with AA contrast',
      'How should I structure empty states in a mobile AI workspace?',
    ],
    iconName: 'compass',
  },
  {
    id: 'wrap-tutor',
    name: 'First Principles',
    subtitle: 'Deep intuition before formal details',
    category: 'Writing',
    systemInstruction:
      'Explain technical and scientific concepts from first principles. Start with an everyday mental model, then layer precise mechanics and a quick sanity check.',
    defaultMode: 'balanced',
    starterPrompts: [
      'Explain how SSE token streaming works from socket to React state',
      'What makes spring physics feel more natural than cubic-bezier easing?',
      'Walk through transformer KV caching using a library desk analogy',
    ],
    iconName: 'book',
  },
];

export const DEFAULT_STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'tpl-spec-critique',
    title: 'Product Spec Critique',
    description: 'Stress-test a feature proposal for edge cases, scope creep, and user friction.',
    wrapId: 'wrap-brief',
    template:
      'Review the following feature proposal for {{product}} targeting {{audience}}.\n\nProposal:\n{{details}}\n\nIdentify the top 3 blind spots, simplify the MVP scope, and propose one measurable success metric.',
    placeholders: {
      product: 'Vesper iOS App',
      audience: 'Busy product designers & founders',
      details: 'Add voice-to-prompt capture on the lock screen widget with auto-tagging.',
    },
  },
  {
    id: 'tpl-microcopy',
    title: 'iOS Microcopy Polish',
    description: 'Refine button labels, empty states, and error messages to feel native and calm.',
    wrapId: 'wrap-editorial',
    template:
      'Rewrite the UI copy for {{surface}} in a {{tone}} tone.\n\nCurrent draft:\n{{draft}}\n\nProvide 3 concise options under 12 words each, plus a 1-line rationale.',
    placeholders: {
      surface: 'Empty prompt library state',
      tone: 'Minimalist, warm, zero hype',
      draft: 'No prompts yet! Click here to supercharge your AI workflow now!',
    },
  },
  {
    id: 'tpl-component-api',
    title: 'Component API Design',
    description: 'Design clean TypeScript props and state invariants before writing UI code.',
    wrapId: 'wrap-architect',
    template:
      'Design a clean, composable TypeScript interface for a {{component}} component in {{framework}}.\n\nRequirements:\n{{requirements}}\n\nInclude prop definitions, accessibility attributes, and a minimal usage snippet.',
    placeholders: {
      component: 'iOS Bottom Sheet',
      framework: 'React + Tailwind',
      requirements: 'Snap points, Escape key close, backdrop dismiss, and keyboard focus trap.',
    },
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  defaultMode: 'balanced',
  streamResponses: true,
  compactDensity: false,
  enterToSend: true,
};

export function createSeedThreads(now = Date.now()): ChatThread[] {
  return [
    {
      id: 'thread-seed-1',
      title: 'iOS Bottom Sheet Spring Spec',
      wrapId: 'wrap-architect',
      mode: 'balanced',
      pinned: true,
      createdAt: now - 1000 * 60 * 90,
      updatedAt: now - 1000 * 60 * 88,
      messages: [
        {
          id: 'msg-seed-1a',
          role: 'user',
          text: 'What spring curve feels closest to native iOS sheets for a web modal?',
          createdAt: now - 1000 * 60 * 90,
        },
        {
          id: 'msg-seed-1b',
          role: 'assistant',
          text: `### Native iOS Sheet Physics\n\nFor a crisp, zero-overshoot iOS presentation feel, use a critically damped spring rather than a generic cubic-bezier curve:\n\n- **Stiffness:** \`380\` to \`420\` for responsive lift\n- **Damping:** \`36\` to \`40\` so the sheet settles cleanly without wobble\n- **Mass:** \`0.9\` for lightweight tactile immediacy\n\n\`\`\`ts\nexport const iosSheetTransition = {\n  type: 'spring',\n  stiffness: 400,\n  damping: 38,\n  mass: 0.9,\n} as const;\n\`\`\`\n\nPair this with \`rounded-t-3xl\`, a centered \`36px × 5px\` grab handle, and \`backdrop-blur-xl\` on the surface.`,
          createdAt: now - 1000 * 60 * 88,
          model: 'gemini-4-hydrogen',
          latencyMs: 640,
          mode: 'balanced',
        },
      ],
    },
    {
      id: 'thread-seed-2',
      title: 'Minimalist Purple Contrast Tokens',
      wrapId: 'wrap-critic',
      mode: 'instant',
      pinned: false,
      createdAt: now - 1000 * 60 * 240,
      updatedAt: now - 1000 * 60 * 238,
      messages: [
        {
          id: 'msg-seed-2a',
          role: 'user',
          text: 'How do I keep a purple palette feeling luxury minimalist instead of neon?',
          createdAt: now - 1000 * 60 * 240,
        },
        {
          id: 'msg-seed-2b',
          role: 'assistant',
          text: `### Disciplined Purple 60-30-10\n\n1. **Keep 60% of the viewport neutral**: Use cool alabaster (\`#F7F6FA\`) in light mode and obsidian slate (\`#0B0A10\`) in dark mode.\n2. **Reserve saturated iris (\`#6D28D9\`) strictly for action points**: Send button, active tab indicator, and primary focus rings.\n3. **Use hairline dividers over heavy borders**: \`rgba(20, 17, 30, 0.07)\` separates grouped iOS rows cleanly without visual noise.`,
          createdAt: now - 1000 * 60 * 238,
          model: 'gemini-3.1-flash-lite',
          latencyMs: 310,
          mode: 'instant',
        },
      ],
    },
  ];
}

export function deriveThreadTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 39).trimEnd()}...`;
}

export function createThread(wrap: WrapPersona, mode?: ReasoningMode, now = Date.now()): ChatThread {
  return {
    id: `thread-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Conversation',
    wrapId: wrap.id,
    mode: mode ?? wrap.defaultMode,
    messages: [],
    createdAt: now,
    updatedAt: now,
    pinned: false,
  };
}

export function appendMessageToThread(
  thread: ChatThread,
  message: ChatMessage,
): ChatThread {
  const nextMessages = [...thread.messages, message];
  const shouldUpdateTitle =
    thread.messages.length === 0 &&
    message.role === 'user' &&
    thread.title === 'New Conversation';

  return {
    ...thread,
    title: shouldUpdateTitle ? deriveThreadTitle(message.text) : thread.title,
    messages: nextMessages,
    updatedAt: message.createdAt,
  };
}

export function sortThreadsPinnedFirst(threads: ChatThread[]): ChatThread[] {
  return [...threads].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt - a.updatedAt;
  });
}

export function filterThreads(threads: ChatThread[], query: string): ChatThread[] {
  const q = query.trim().toLowerCase();
  if (!q) return sortThreadsPinnedFirst(threads);
  return sortThreadsPinnedFirst(threads).filter((t) => {
    if (t.title.toLowerCase().includes(q)) return true;
    return t.messages.some((m) => m.text.toLowerCase().includes(q));
  });
}

export function extractTemplateVariables(template: string): string[] {
  const matches = template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  const seen = new Set<string>();
  const vars: string[] = [];
  for (const match of matches) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      vars.push(key);
    }
  }
  return vars;
}

export function interpolateTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key: string) => {
    const val = values[key];
    return val !== undefined && val.trim() !== '' ? val : `[${key}]`;
  });
}

export interface WrapDraftInput {
  name: string;
  subtitle: string;
  systemInstruction: string;
  category: WrapPersona['category'];
  defaultMode: ReasoningMode;
}

export function validateWrapInput(input: WrapDraftInput): string | null {
  if (input.name.trim().length < 2) {
    return 'Wrap name must be at least 2 characters.';
  }
  if (input.systemInstruction.trim().length < 10) {
    return 'System instruction must be at least 10 characters.';
  }
  return null;
}

export function formatLatency(ms?: number): string {
  if (ms === undefined || Number.isNaN(ms)) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(Math.round(ms / 100) / 10).toFixed(1)} s`;
}

export function getModeLabel(mode: ReasoningMode): string {
  switch (mode) {
    case 'instant':
      return 'Instant';
    case 'deep':
      return 'Deep Think';
    case 'balanced':
    default:
      return 'Balanced';
  }
}
