import type { BillingCycle, PlanId, ReasoningMode } from '../types';

export interface SaasPlan {
  id: PlanId;
  name: string;
  audience: string;
  monthlyPriceCents: number;
  annualMonthlyPriceCents: number;
  messageQuota: number;
  customWrapLimit: number | null; // null means unlimited
  deepThinkEnabled: boolean;
  multimodalEnabled: boolean;
  priorityThroughput: boolean;
  highlights: string[];
}

export const SAAS_PLANS: SaasPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For individuals exploring wraps',
    monthlyPriceCents: 0,
    annualMonthlyPriceCents: 0,
    messageQuota: 50,
    customWrapLimit: 3,
    deepThinkEnabled: false,
    multimodalEnabled: true,
    priorityThroughput: false,
    highlights: [
      '50 AI wrap messages / month',
      'Up to 3 custom wraps',
      'Instant & Balanced reasoning',
      'Google cloud thread sync',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For daily builders & writers',
    monthlyPriceCents: 1900,
    annualMonthlyPriceCents: 1500,
    messageQuota: 1500,
    customWrapLimit: null,
    deepThinkEnabled: true,
    multimodalEnabled: true,
    priorityThroughput: false,
    highlights: [
      '1,500 AI wrap messages / month',
      'Unlimited custom wraps',
      'Deep Think high-reasoning mode',
      'Prompt Studio & image analysis',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    audience: 'For scaling product teams',
    monthlyPriceCents: 4900,
    annualMonthlyPriceCents: 3900,
    messageQuota: 10000,
    customWrapLimit: null,
    deepThinkEnabled: true,
    multimodalEnabled: true,
    priorityThroughput: true,
    highlights: [
      '10,000 AI wrap messages / month',
      'Unlimited custom wraps',
      'Priority streaming throughput',
      'Full JSON export & billing ledger',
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
  return { percent, state: 'nominal', label: 'Active · Within quota' };
}

export function canSendMessage(messagesUsed: number, messageQuota: number): boolean {
  return messagesUsed < messageQuota;
}

export function canUseReasoningMode(planId: PlanId, mode: ReasoningMode): boolean {
  if (mode !== 'deep') return true;
  return getPlanById(planId).deepThinkEnabled;
}

export function canCreateCustomWrap(planId: PlanId, existingCustomCount: number): boolean {
  const limit = getPlanById(planId).customWrapLimit;
  if (limit === null) return true;
  return existingCustomCount < limit;
}
