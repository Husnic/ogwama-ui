import type { Settings } from "./types";

/** Fee lines shown before payment (FR-070–FR-072). All kobo; one rounding rule (half-up to kobo). */
export function feeLines(billKobo: number, s: Settings, opts: { waived?: boolean; digital?: boolean } = {}) {
  const digital = opts.digital ?? true;
  const eCharge = !digital || opts.waived ? 0 : Math.min(Math.round(billKobo * s.eChargeRate), s.eChargeCap);
  const base = billKobo + eCharge;
  // provider fee (Paystack-style): % + flat (flat waived under ₦2,500), capped; passed to payer
  const providerFee = !digital ? 0 : Math.min(Math.round(base * s.providerFeeRate) + (base >= 250000 ? s.providerFeeFlat : 0), s.providerFeeCap);
  return { bill: billKobo, eCharge, providerFee, total: base + providerFee };
}

/** Split a bill payment between PSP and agency so the parts sum exactly (FR-054). */
export function split(amountKobo: number, pspPct: number) {
  const pspShare = Math.floor((amountKobo * pspPct) / 100);
  return { pspShare, agencyShare: amountKobo - pspShare };
}
