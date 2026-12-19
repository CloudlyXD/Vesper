export type ReasoningMode = 'instant' | 'balanced' | 'deep';

export type EffortLevel = 'low' | 'medium' | 'high' | 'extra' | 'max';

export type TabId = 'chat' | 'roleplay' | 'billing' | 'settings';

export type SettingsPage = 'root' | 'account' | 'personalization' | 'general' | 'data';

export type WrapCategory = 'All' | 'Writing' | 'Engineering' | 'Strategy' | 'Custom';

export type PlanId = 'starter' | 'pro' | 'team';

export type BillingCycle = 'monthly' | 'annual';

export type SubscriptionStatus = 'active' | 'trialing' | 'canceled';

export type ChatVibe = 'natural' | 'concise' | 'playful' | 'thoughtful';

export interface BirthdayReward {
  year: number;
  variant: 'boost_pack' | 'founders_pass';
  claimedAt: number;
  expiresAt: number;
  bonusCredits: number;
  deepPassesRemaining: number;
  discountPercent?: number;
  promoCode?: string;
  earlyAccess: boolean;
}

export interface PersonalizationPrefs {
  nickname: string;
  chatVibe: ChatVibe;
  rpRichNarration: boolean;
  customPromptEnabled?: boolean;
  customInstructions?: string;
  aboutUser?: string;
  rpAgeVerified?: boolean;
  birthday?: string; // "MM-DD"
  birthYear?: number;
  birthdayLockedUntil?: number;
  birthdayReward?: BirthdayReward | null;
  notifications?: VesperNotification[];
}

export interface VesperNotification {
  id: string;
  title: string;
  preview: string;
  detail: string;
  category: 'reward' | 'early_access' | 'feature' | 'system';
  createdAt: number;
  read: boolean;
  badge?: string;
}

export interface AiModelOption {
  id: string;
  name: string;
  tagline: string;
  badge?: string;
  comingSoon?: boolean;
}

export type RoleplayGenre =
  | 'All'
  | 'Romance'
  | 'Mystery & Noir'
  | 'Fantasy'
  | 'Sci-Fi'
  | 'Slice of Life'
  | 'Thriller';

export interface RoleplayStory {
  id: string;
  title: string;
  characterName: string;
  characterRole: string;
  genre: Exclude<RoleplayGenre, 'All'>;
  tropes: string[];
  premise: string;
  personality: string;
  userRole: string;
  openingScene: string;
  gradient: string;
  accentHex: string;
  featured?: boolean;
  isCustom?: boolean;
}

export interface WrapPersona {
  id: string;
  name: string;
  subtitle: string;
  category: Exclude<WrapCategory, 'All'>;
  systemInstruction: string;
  defaultMode: ReasoningMode;
  starterPrompts: string[];
  iconName: 'sparkles' | 'code' | 'feather' | 'layers' | 'compass' | 'book';
  isCustom?: boolean;
  pinned?: boolean;
}

export interface MessageAttachment {
  name: string;
  mimeType: string;
  data: string;
  previewUrl: string;
}

export type DebaterId = 'veloris' | 'drazen' | 'nyxara' | 'torvek';

export type DebateStance = 'opening' | 'attack' | 'defend' | 'concede' | 'pivot';

export interface DebateTurn {
  id: string;
  round: number;
  debaterId: DebaterId;
  stance: DebateStance;
  targetId?: DebaterId;
  content: string;
  status: 'thinking' | 'streaming' | 'done' | 'dropped';
}

export interface DebateState {
  active: boolean;
  phase: 'preparing' | 'debating' | 'synthesizing' | 'done' | 'error';
  round: number;
  totalRounds: number;
  activeDebaterId?: DebaterId;
  targetDebaterId?: DebaterId;
  statusText: string;
  turns: DebateTurn[];
  error?: string;
}

export interface MessageBranch {
  text: string;
  tail: ChatMessage[];
}

export interface WebSearchSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
}

export interface WebSearchInfo {
  queries: string[];
  sources: WebSearchSource[];
  status: 'searching' | 'done';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  attachment?: MessageAttachment;
  thoughts?: string;
  thinkingMs?: number;
  webSearch?: WebSearchInfo;
  debate?: DebateState;
  model?: string;
  latencyMs?: number;
  mode?: ReasoningMode;
  error?: string;
  branches?: MessageBranch[];
  activeBranchIndex?: number;
}

export interface ChatThread {
  id: string;
  title: string;
  wrapId: string;
  mode: ReasoningMode;
  kind?: 'chat' | 'roleplay';
  storyId?: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  messagesLoaded?: boolean;
  messageCount?: number;
}

export interface StudioTemplate {
  id: string;
  title: string;
  description: string;
  wrapId: string;
  template: string;
  placeholders: Record<string, string>;
}

export type ThemePreference = 'light' | 'dark';

export interface AppSettings {
  theme: ThemePreference;
  defaultMode: ReasoningMode;
  effortLevel?: EffortLevel;
  streamResponses: boolean;
  compactDensity: boolean;
  enterToSend: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  messagesUsed: number;
  messageQuota: number;
}

export interface BillingInvoice {
  id: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  status: 'paid' | 'void';
  description: string;
  createdAt: number;
}
