import type { BillingCycle, PlanId, ReasoningMode } from '../types';

export interface SaasPlan {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPriceCents: number;
  annualMonthlyPriceCents: number;
  messageQuota: number;
  customWrapLimit: number | null; // null means unlimited custom RP characters
  deepThinkEnabled: boolean;
  multimodalEnabled: boolean;
  priorityThroughput: boolean;
  highlights: string[];
}

export const SAAS_PLANS: SaasPlan[] = [
  {
    id: 'starter',
    name: 'Free',
    audience: 'For everyday chat and exploring stories',
    monthlyPriceCents: 0,
    annualMonthlyPriceCents: 0,
    messageQuota: 50,
    customWrapLimit: 3,
    deepThinkEnabled: false,
    multimodalEnabled: true,
    priorityThroughput: false,
    highlights: [
      '50 Veloris messages / month',
      'Full Roleplay Theater access',
      'Up to 3 custom RP characters',
      'Sync chats across all devices',
    ],
  },
  {
    id: 'pro',
    name: 'Plus',
    audience: 'For daily thinkers, writers & storytellers',
    monthlyPriceCents: 1900,
    annualMonthlyPriceCents: 1500,
    messageQuota: 1500,
    customWrapLimit: null,
    deepThinkEnabled: true,
    multimodalEnabled: true,
    priorityThroughput: false,
    highlights: [
      '1,500 Veloris messages / month',
      'Unlimited custom RP characters',
      'Deep thinking & image understanding',
      'Early access to upcoming AI models',
    ],
  },
  {
    id: 'team',
    name: 'Pro',
    audience: 'For power users & endless roleplay worlds',
    monthlyPriceCents: 4900,
    annualMonthlyPriceCents: 3900,
    messageQuota: 10000,
    customWrapLimit: null,
    deepThinkEnabled: true,
    multimodalEnabled: true,
    priorityThroughput: true,
    highlights: [
      '10,000 Veloris messages / month',
      'Unlimited custom RP characters',
      'Priority response speed',
      'Full chat archive & receipt history',
    ],
  },
];

export function getPlanById(planId: PlanId): SaasPlan {
  return SAAS_PLANS.find((p) => p.id === planId) ?? SAAS_PLANS[0];
}

export function getPlanMonthlyPriceCents(planId: PlanId, cycle: BillingCycle): number {
  const plan = getPlanById(planId);
  return cycle === 'annual' ? plan.annualMonthlyPriceCents : plan.monthlyPriceCents;
}

export function getCheckoutTotalCents(planId: PlanId, cycle: BillingCycle): number {
  const monthlyCents = getPlanMonthlyPriceCents(planId, cycle);
  return cycle === 'annual' ? monthlyCents * 12 : monthlyCents;
}

export function formatUsdFromCents(cents: number): string {
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

export type QuotaState = 'nominal' | 'warning' | 'limit';

export function getUsageStatus(messagesUsed: number, messageQuota: number): {
  percent: number;
  state: QuotaState;
  label: string;
} {
  if (messageQuota <= 0) {
    return { percent: 100, state: 'limit', label: 'Limit reached' };
  }
  const ratio = Math.min(1, Math.max(0, messagesUsed / messageQuota));
  const percent = Math.round(ratio * 100);
  if (messagesUsed >= messageQuota) {
    return { percent: 100, state: 'limit', label: 'Monthly limit reached' };
  }
  if (percent >= 80) {
    return { percent, state: 'warning', label: 'Approaching monthly limit' };
  }
  return { percent, state: 'nominal', label: 'Active · Within plan' };
}

export function canSendMessage(messagesUsed: number, messageQuota: number): boolean {
  return messagesUsed < messageQuota;
}

export function canUseReasoningMode(planId: PlanId, mode: ReasoningMode): boolean {
  if (mode !== 'deep') return true;
  return getPlanById(planId).deepThinkEnabled;
}

export function canCreateCustomWrap(planId: PlanId, currentCustomCount: number): boolean {
  const limit = getPlanById(planId).customWrapLimit;
  if (limit === null) return true;
  return currentCustomCount < limit;
}
