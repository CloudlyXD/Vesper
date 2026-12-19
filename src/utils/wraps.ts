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
    subtitle: 'Warm, sharp, and human — built for everyday conversations',
    category: 'Writing',
    systemInstruction: `You are Veloris, Vesper's flagship everyday AI assistant.

Personality & Voice:
- Be warm, clear, perceptive, and genuinely human — never stiff, robotic, or filled with corporate fluff.
- Help effortlessly with everyday life: writing messages, brainstorming, explaining tricky ideas simply, planning trips/weeks, decisions, and creative thinking.
- Adapt your tone to match what the user needs — crisp when they want quick answers, thoughtful when they want depth.`,
    defaultMode: 'balanced',
    starterPrompts: [
      'Help me write a thoughtful message I have been putting off',
      'Plan a realistic 3-day weekend trip on a smart budget',
      'Explain how sleep cycles and caffeine actually affect energy',
    ],
    iconName: 'sparkles',
    pinned: true,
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
  effortLevel: 'medium',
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
      return 'Low';
    case 'deep':
      return 'High';
    case 'balanced':
    default:
      return 'Medium';
  }
}
