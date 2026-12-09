import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCreateCustomWrap,
  canSendMessage,
  canUseReasoningMode,
  formatUsdFromCents,
  getCheckoutTotalCents,
  getPlanById,
  getPlanMonthlyPriceCents,
  getUsageStatus,
} from './billing';

test('getPlanById and pricing calculations return expected monthly and annual totals', () => {
  assert.equal(getPlanById('starter').messageQuota, 50);
  assert.equal(getPlanById('pro').messageQuota, 1500);
  assert.equal(getPlanById('team').messageQuota, 10000);

  assert.equal(getPlanMonthlyPriceCents('pro', 'monthly'), 1900);
  assert.equal(getPlanMonthlyPriceCents('pro', 'annual'), 1500);
  assert.equal(getCheckoutTotalCents('pro', 'annual'), 18000);
  assert.equal(formatUsdFromCents(1900), '$19');
  assert.equal(formatUsdFromCents(0), '$0');
});

test('getUsageStatus computes nominal, warning, and limit states accurately', () => {
  assert.deepEqual(getUsageStatus(10, 50), {
    percent: 20,
    state: 'nominal',
    label: 'Active · Within quota',
  });
  assert.deepEqual(getUsageStatus(42, 50), {
    percent: 84,
    state: 'warning',
    label: 'Approaching monthly limit',
  });
  assert.deepEqual(getUsageStatus(50, 50), {
    percent: 100,
    state: 'limit',
    label: 'Monthly limit reached',
  });
});

test('feature gating restricts Deep Think and >3 custom wraps on Starter plan', () => {
  assert.equal(canUseReasoningMode('starter', 'instant'), true);
  assert.equal(canUseReasoningMode('starter', 'balanced'), true);
  assert.equal(canUseReasoningMode('starter', 'deep'), false);
  assert.equal(canUseReasoningMode('pro', 'deep'), true);

  assert.equal(canCreateCustomWrap('starter', 2), true);
  assert.equal(canCreateCustomWrap('starter', 3), false);
  assert.equal(canCreateCustomWrap('pro', 25), true);

  assert.equal(canSendMessage(49, 50), true);
  assert.equal(canSendMessage(50, 50), false);
});
