import { useState } from 'react';
import { ArrowRight, Check, CreditCard, Download, Lock } from 'lucide-react';
import type { BillingCycle, BillingInvoice, PlanId, UserProfile } from '../types';
import {
  SAAS_PLANS,
  formatUsdFromCents,
  getCheckoutTotalCents,
  getPlanById,
  getPlanMonthlyPriceCents,
  getUsageStatus,
  type SaasPlan,
} from '../utils/billing';
import { IosBottomSheet } from './IosBottomSheet';
import { IosSegmentedControl } from './IosSegmentedControl';

interface BillingViewProps {
  profile: UserProfile | null;
  invoices: BillingInvoice[];
  customWrapCount: number;
  loadingCloud: boolean;
  isSignedIn: boolean;
  onRequireSignIn: (reason?: string) => void;
  onConfirmPlanChange: (planId: PlanId, cycle: BillingCycle) => Promise<void>;
}

function formatInvoiceDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return 'Today';
  }
}

export function BillingView({
  profile,
  invoices,
  customWrapCount,
  loadingCloud,
  isSignedIn,
  onRequireSignIn,
  onConfirmPlanChange,
}: BillingViewProps) {
  const [cycle, setCycle] = useState<BillingCycle>(profile?.billingCycle ?? 'monthly');
  const [checkoutPlan, setCheckoutPlan] = useState<SaasPlan | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const activePlanId: PlanId = profile?.planId ?? 'starter';
  const activePlan = getPlanById(activePlanId);
  const messagesUsed = profile?.messagesUsed ?? 0;
  const messageQuota = profile?.messageQuota ?? activePlan.messageQuota;
  const usage = getUsageStatus(messagesUsed, messageQuota);

  const handleSelectPlanClick = (plan: SaasPlan) => {
    setBillingError(null);
    if (!isSignedIn) {
      onRequireSignIn(`Sign in with Google to switch your workspace to ${plan.name}.`);
      return;
    }
    setCheckoutPlan(plan);
  };

  const handleConfirmCheckout = async () => {
    if (!checkoutPlan) return;
    setSubmitting(true);
    setBillingError(null);
    try {
      await onConfirmPlanChange(checkoutPlan.id, cycle);
      setSuccessNote(
        `Your workspace is now on ${checkoutPlan.name} (${cycle === 'annual' ? 'Annual' : 'Monthly'}).`,
      );
      setCheckoutPlan(null);
    } catch (err) {
      setBillingError(
        err instanceof Error ? err.message : 'Unable to update subscription plan.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = (inv: BillingInvoice) => {
    const lines = [
      'VESPER WORKSPACE RECEIPT',
      `Invoice ID: ${inv.id}`,
      `Date: ${formatInvoiceDate(inv.createdAt)}`,
      `Account: ${profile?.email ?? 'Google Workspace Account'}`,
      `Description: ${inv.description}`,
      `Billing Cycle: ${inv.billingCycle === 'annual' ? 'Annual' : 'Monthly'}`,
      `Amount Paid: ${formatUsdFromCents(inv.amountCents)} ${inv.currency}`,
      `Status: ${inv.status.toUpperCase()}`,
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progressColor =
    usage.state === 'limit'
      ? 'bg-rose-500'
      : usage.state === 'warning'
        ? 'bg-amber-500'
        : 'bg-[#6D28D9] dark:bg-[#A78BFA]';

  return (
    <div className="h-full overflow-y-auto vesper-scroll px-4 sm:px-6 lg:px-10 pt-[88px] md:pt-20 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <div className="max-w-5xl mx-auto space-y-7">
        {/* Header + Billing Cadence Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#14111E] dark:text-[#F4F2FA] [text-wrap:balance]">
              Plans &amp; Billing
            </h1>
            <p className="text-sm text-[#645E78] dark:text-[#9E97B5]">
              Manage your monthly messages, custom Roleplay characters, and receipts.
            </p>
          </div>

          <div className="self-start sm:self-auto">
            <IosSegmentedControl<BillingCycle>
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'annual', label: 'Annual · -20%' },
              ]}
              value={cycle}
              onChange={setCycle}
              layoutId="billing-cadence-toggle"
              ariaLabel="Billing cycle"
              size="sm"
            />
          </div>
        </div>

        {successNote && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 border border-[#6D28D9]/25 text-xs sm:text-sm text-[#4C1D95] dark:text-[#EDE9FE]"
          >
            <span>{successNote}</span>
            <button
              type="button"
              onClick={() => setSuccessNote(null)}
              className="text-xs font-semibold hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Current Plan & Quota Usage Overview */}
        <section className="rounded-[28px] ios-glass-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#645E78] dark:text-[#9E97B5]">
                <span className="whitespace-nowrap">Current Plan</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#6D28D9] dark:text-[#C4B5FD]">
                  {isSignedIn ? usage.label : 'Sign in for live usage'}
                </span>
              </div>
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-xl sm:text-2xl font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  {activePlan.name}
                </h2>
                <span className="text-sm text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                  {formatUsdFromCents(
                    getPlanMonthlyPriceCents(
                      activePlan.id,
                      profile?.billingCycle ?? cycle,
                    ),
                  )}
                  /mo
                </span>
              </div>
            </div>

            {!isSignedIn ? (
              <button
                type="button"
                onClick={() =>
                  onRequireSignIn('Sign in with Google to track usage and upgrade your plan.')
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium ios-plum-button text-white shrink-0 active:scale-[0.98]"
              >
                <span>Sign in with Google</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <div className="text-left sm:text-right">
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  Account
                </p>
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  {profile?.email}
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* Monthly Message Quota Bar */}
            <div className="p-4 rounded-2xl bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#4A4361] dark:text-[#C5BEDB]">
                  Monthly AI Messages
                </span>
                <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA] tabular-nums">
                  {messagesUsed.toLocaleString()} / {messageQuota.toLocaleString()}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${progressColor}`}
                  style={{ width: `${usage.percent}%` }}
                />
              </div>
              <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                {Math.max(0, messageQuota - messagesUsed).toLocaleString()} messages remaining in current period
              </p>
            </div>

            {/* Custom Character Capacity */}
            <div className="p-4 rounded-2xl bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#4A4361] dark:text-[#C5BEDB]">
                  Custom Characters
                </span>
                <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA] tabular-nums">
                  {activePlan.customWrapLimit === null
                    ? `${customWrapCount} · Unlimited`
                    : `${customWrapCount} / ${activePlan.customWrapLimit}`}
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#6D28D9] dark:bg-[#A78BFA] transition-all duration-300"
                  style={{
                    width:
                      activePlan.customWrapLimit === null
                        ? `${Math.min(100, customWrapCount * 15)}%`
                        : `${Math.min(100, Math.round((customWrapCount / activePlan.customWrapLimit) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5]">
                {activePlan.deepThinkEnabled
                  ? 'Deep response mode & unlimited characters unlocked'
                  : 'Upgrade to Plus for Deep responses & unlimited characters'}
              </p>
            </div>
          </div>
        </section>

        {/* 3 Plan Tier Cards */}
        <section aria-label="Subscription plans" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {SAAS_PLANS.map((plan) => {
            const isCurrent = isSignedIn && activePlanId === plan.id && (profile?.billingCycle ?? 'monthly') === cycle;
            const isSameTierDifferentCycle = isSignedIn && activePlanId === plan.id && !isCurrent;
            const monthlyPriceCents = getPlanMonthlyPriceCents(plan.id, cycle);
            const isHighlighted = plan.id === 'pro';

            return (
              <div
                key={plan.id}
                className={`flex flex-col justify-between p-5 sm:p-6 rounded-[28px] ios-glass-card space-y-6 ${isHighlighted
                  ? 'ring-1 ring-[#6D28D9]/45 dark:ring-[#8B5CF6]/55'
                  : ''
                  }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-[#645E78] dark:text-[#9E97B5] mt-0.5">
                        {plan.audience}
                      </p>
                    </div>
                    {isHighlighted && (
                      <span className="text-[11px] font-semibold text-[#6D28D9] dark:text-[#C4B5FD] whitespace-nowrap">
                        Most popular
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline gap-1 tabular-nums">
                      <span className="text-3xl font-bold tracking-tight text-[#14111E] dark:text-[#F4F2FA]">
                        {formatUsdFromCents(monthlyPriceCents)}
                      </span>
                      <span className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                        / month
                      </span>
                    </div>
                    <p className="text-[11px] text-[#645E78] dark:text-[#9E97B5] tabular-nums">
                      {monthlyPriceCents === 0
                        ? 'Free forever for personal exploration'
                        : cycle === 'annual'
                          ? `Billed ${formatUsdFromCents(getCheckoutTotalCents(plan.id, 'annual'))} annually`
                          : 'Billed monthly · Cancel anytime'}
                    </p>
                  </div>

                  <ul className="space-y-2.5 pt-1 text-xs sm:text-[13px] text-[#4A4361] dark:text-[#C5BEDB]">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => handleSelectPlanClick(plan)}
                  className={`w-full min-h-[44px] px-4 py-2.5 rounded-2xl text-sm font-medium transition-all active:scale-[0.98] ${isCurrent
                    ? 'bg-black/[0.05] dark:bg-white/[0.08] text-[#645E78] dark:text-[#9E97B5] cursor-default'
                    : isHighlighted
                      ? 'ios-plum-button text-white'
                      : 'bg-[#6D28D9]/10 dark:bg-[#8B5CF6]/20 hover:bg-[#6D28D9]/16 dark:hover:bg-[#8B5CF6]/28 text-[#5B21B6] dark:text-[#DDD6FE]'
                    }`}
                >
                  {isCurrent
                    ? 'Current Plan'
                    : isSameTierDifferentCycle
                      ? `Switch to ${cycle === 'annual' ? 'Annual' : 'Monthly'}`
                      : plan.id === 'starter'
                        ? isSignedIn
                          ? 'Switch to Starter'
                          : 'Get Started'
                        : `Upgrade to ${plan.name}`}
                </button>
              </div>
            );
          })}
        </section>

        {/* Feature & Limit Comparison Table */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] px-1">
            Plan Comparison
          </h2>
          <div className="rounded-[24px] ios-glass-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-[#645E78] dark:text-[#9E97B5]">
                    <th className="py-3.5 px-4 font-medium">Capability</th>
                    <th className="py-3.5 px-4 font-medium">Starter</th>
                    <th className="py-3.5 px-4 font-medium text-[#6D28D9] dark:text-[#C4B5FD]">
                      Pro
                    </th>
                    <th className="py-3.5 px-4 font-medium">Team</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-[#14111E] dark:text-[#F4F2FA] tabular-nums">
                  <tr>
                    <td className="py-3 px-4 text-[#4A4361] dark:text-[#C5BEDB]">Monthly messages</td>
                    <td className="py-3 px-4">50</td>
                    <td className="py-3 px-4 font-medium">1,500</td>
                    <td className="py-3 px-4 font-medium">10,000</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-[#4A4361] dark:text-[#C5BEDB]">Custom AI wraps</td>
                    <td className="py-3 px-4">Up to 3</td>
                    <td className="py-3 px-4">Unlimited</td>
                    <td className="py-3 px-4">Unlimited</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-[#4A4361] dark:text-[#C5BEDB]">Deep Think reasoning</td>
                    <td className="py-3 px-4 text-[#645E78] dark:text-[#9E97B5]">
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        Pro+
                      </span>
                    </td>
                    <td className="py-3 px-4">Included</td>
                    <td className="py-3 px-4">Included</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-[#4A4361] dark:text-[#C5BEDB]">Prompt Studio & Vision</td>
                    <td className="py-3 px-4">Included</td>
                    <td className="py-3 px-4">Included</td>
                    <td className="py-3 px-4">Included</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-[#4A4361] dark:text-[#C5BEDB]">Streaming priority</td>
                    <td className="py-3 px-4 text-[#645E78] dark:text-[#9E97B5]">Standard</td>
                    <td className="py-3 px-4">Fast</td>
                    <td className="py-3 px-4">Priority</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Invoice History */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#14111E] dark:text-[#F4F2FA] px-1">
            Billing History
          </h2>
          <div className="rounded-[24px] ios-glass-card overflow-hidden">
            {loadingCloud ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-4 w-48 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
                <div className="h-4 w-full rounded bg-black/[0.05] dark:bg-white/[0.06]" />
              </div>
            ) : invoices.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <CreditCard
                  className="w-6 h-6 mx-auto text-[#645E78] dark:text-[#9E97B5]"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  No invoices yet
                </p>
                <p className="text-xs text-[#645E78] dark:text-[#9E97B5]">
                  {isSignedIn
                    ? 'Plan upgrades and subscription receipts will appear here automatically.'
                    : 'Sign in with Google to view your workspace invoices and receipts.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-[#645E78] dark:text-[#9E97B5]">
                      <th className="py-3 px-4 font-medium">Date</th>
                      <th className="py-3 px-4 font-medium">Plan</th>
                      <th className="py-3 px-4 font-medium">Cycle</th>
                      <th className="py-3 px-4 font-medium">Amount</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06] tabular-nums">
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="text-[#14111E] dark:text-[#F4F2FA]">
                        <td className="py-3 px-4 whitespace-nowrap text-[#645E78] dark:text-[#9E97B5]">
                          {formatInvoiceDate(inv.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-medium">{inv.description}</td>
                        <td className="py-3 px-4 capitalize text-[#645E78] dark:text-[#9E97B5]">
                          {inv.billingCycle}
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {formatUsdFromCents(inv.amountCents)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 capitalize">
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(inv)}
                            aria-label={`Download receipt ${inv.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-xl text-xs font-medium text-[#6D28D9] dark:text-[#C4B5FD] hover:bg-[#6D28D9]/10 dark:hover:bg-[#8B5CF6]/20 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Receipt</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Simulated SaaS Checkout Sheet */}
      <IosBottomSheet
        open={Boolean(checkoutPlan)}
        onClose={() => {
          if (!submitting) {
            setCheckoutPlan(null);
            setBillingError(null);
          }
        }}
        title={checkoutPlan ? `Confirm ${checkoutPlan.name} Plan` : 'Confirm Plan'}
        subtitle="Review your new quota and workspace billing details"
      >
        {checkoutPlan && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-white/65 dark:bg-white/[0.05] border border-white/80 dark:border-white/[0.08] divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[#645E78] dark:text-[#9E97B5]">Plan</span>
                <span className="font-semibold text-[#14111E] dark:text-[#F4F2FA]">
                  Vesper {checkoutPlan.name} · {cycle === 'annual' ? 'Annual' : 'Monthly'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 tabular-nums">
                <span className="text-[#645E78] dark:text-[#9E97B5]">Monthly Quota</span>
                <span className="font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  {checkoutPlan.messageQuota.toLocaleString()} messages / mo
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[#645E78] dark:text-[#9E97B5]">Billing Account</span>
                <span className="font-medium text-[#14111E] dark:text-[#F4F2FA] truncate max-w-[200px]">
                  {profile?.email ?? 'Google Account'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5 tabular-nums">
                <span className="font-medium text-[#14111E] dark:text-[#F4F2FA]">
                  Total Due Today
                </span>
                <span className="text-lg font-bold text-[#6D28D9] dark:text-[#C4B5FD]">
                  {formatUsdFromCents(getCheckoutTotalCents(checkoutPlan.id, cycle))}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#645E78] dark:text-[#9E97B5] leading-relaxed">
              Workspace plan changes update your quota immediately and generate an invoice in your cloud billing ledger. No live credit card charge is processed in this workspace.
            </p>

            {billingError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-200"
              >
                {billingError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCheckoutPlan(null)}
                className="px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium text-[#645E78] dark:text-[#9E97B5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmCheckout()}
                className="px-5 py-2.5 min-h-[44px] rounded-2xl text-sm font-semibold ios-plum-button text-white disabled:opacity-60 transition-all active:scale-[0.98]"
              >
                {submitting ? 'Updating Plan…' : 'Confirm Plan Change'}
              </button>
            </div>
          </div>
        )}
      </IosBottomSheet>
    </div>
  );
}
