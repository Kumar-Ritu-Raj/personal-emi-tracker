import Decimal from 'decimal.js'

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })

export function rupeesToPaise(rupees: number | string): number {
  const d = new Decimal(rupees)
  return d.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
}

export function paiseToRupees(paise: number): Decimal {
  return new Decimal(paise).div(100)
}

export function parseRupeeInput(value: string): number {
  const cleaned = value.replace(/[,₹\s]/g, '')
  if (!cleaned) return 0
  return rupeesToPaise(cleaned)
}

export function formatINR(paise: number, fractionDigits = 0): string {
  const rupees = paiseToRupees(paise).toNumber()
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(rupees)
}

export function formatINRPlain(paise: number): string {
  const rupees = paiseToRupees(paise).toNumber()
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(rupees)
}

export function formatPercent(value: string | number, digits = 2): string {
  const n = typeof value === 'string' ? parseFloat(value) : value
  if (!Number.isFinite(n)) return '0.00%'
  return `${n.toFixed(digits)}%`
}

export function clampPaise(value: number, min = 0): number {
  return Math.max(min, Math.round(value))
}