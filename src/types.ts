export type ReasoningMode = 'instant' | 'balanced' | 'deep';

export type TabId = 'chat' | 'wraps' | 'studio' | 'billing' | 'settings';

export type WrapCategory = 'All' | 'Writing' | 'Engineering' | 'Strategy' | 'Custom';

export type PlanId = 'starter' | 'pro' | 'team';

export type BillingCycle = 'monthly' | 'annual';

export type SubscriptionStatus = 'active' | 'trialing' | 'canceled';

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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  attachment?: MessageAttachment;
  model?: string;
  latencyMs?: number;
  mode?: ReasoningMode;
  error?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  wrapId: string;
  mode: ReasoningMode;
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
