import Decimal from 'decimal.js'

/** Standard reducing-balance EMI in paise */
export function calculateEmiPaise(
  principalPaise: number,
  annualRatePercent: string,
  tenureMonths: number,
): number {
  if (tenureMonths <= 0) return 0
  if (principalPaise <= 0) return 0
  const rate = parseFloat(annualRatePercent)
  if (rate === 0) {
    return new Decimal(principalPaise)
      .div(tenureMonths)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toNumber()
  }
  const r = new Decimal(rate).div(1200)
  const n = tenureMonths
  const p = new Decimal(principalPaise)
  const onePlusR = r.plus(1)
  const pow = onePlusR.pow(n)
  const emi = p.mul(r).mul(pow).div(pow.minus(1))
  return emi.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
}

/**
 * Remaining EMIs on monthly reducing balance:
 * n = ln(EMI / (EMI − P×r)) / ln(1+r),  r = annual% / 12
 * (same as n = −ln(1 − r×P/EMI) / ln(1+r))
 */
export function tenureMonthsForEmi(
  principalPaise: number,
  annualRatePercent: string,
  emiPaise: number,
): number | null {
  if (principalPaise <= 0 || emiPaise <= 0) return 0
  const rate = parseFloat(annualRatePercent)
  if (rate === 0) {
    return Math.ceil(principalPaise / emiPaise)
  }
  const r = rate / 1200
  const interestOnly = principalPaise * r
  if (emiPaise <= interestOnly) return null
  const n =
    Math.log(emiPaise / (emiPaise - principalPaise * r)) / Math.log(1 + r)
  return Math.ceil(n)
}