import Decimal from 'decimal.js'
import { addDays, addMonths, differenceInCalendarDays, isLeapYear, startOfDay } from 'date-fns'
import type { DayCountConvention, InterestMethod } from '../types/loan'

export function parseISODate(iso: string): Date {
  return startOfDay(new Date(iso + 'T00:00:00'))
}

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function daysBetween(from: Date, to: Date): number {
  return Math.max(0, differenceInCalendarDays(to, from))
}

/** Daily interest in paise for one day */
export function dailyInterestPaise(
  principalPaise: number,
  annualRatePercent: string,
  dayCount: DayCountConvention,
): number {
  if (principalPaise <= 0) return 0
  const rate = new Decimal(annualRatePercent)
  if (rate.lte(0)) return 0
  const daily = new Decimal(principalPaise)
    .mul(rate)
    .div(dayCount === 365 ? 36500 : 36000)
  return daily.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
}

/** Accrue interest from start (inclusive) to end (exclusive) */
export function accrueInterestPaise(
  principalPaise: number,
  annualRatePercent: string,
  fromDate: Date,
  toDate: Date,
  dayCount: DayCountConvention,
): number {
  if (principalPaise <= 0 || fromDate >= toDate) return 0
  let total = 0
  let cursor = fromDate
  while (cursor < toDate) {
    const daily = dailyInterestPaise(principalPaise, annualRatePercent, dayCount)
    total += daily
    cursor = addDays(cursor, 1)
  }
  return total
}

/** Accrue using exactly one configured method; never mix daily and monthly rules. */
export function accrueInterestForMethodPaise(
  principalPaise: number,
  annualRatePercent: string,
  fromDate: Date,
  toDate: Date,
  dayCount: DayCountConvention,
  method: InterestMethod,
): number {
  if (method === 'dailyReducing') {
    return accrueInterestPaise(
      principalPaise,
      annualRatePercent,
      fromDate,
      toDate,
      dayCount,
    )
  }

  if (principalPaise <= 0 || fromDate >= toDate) return 0
  let total = 0
  let cursor = fromDate
  while (addMonths(cursor, 1) <= toDate) {
    total += monthlyInterestMonthlyRestPaise(principalPaise, annualRatePercent)
    cursor = addMonths(cursor, 1)
  }
  return total
}

/** Monthly-rest estimate: P × (annual rate ÷ 12) — matches standard amortization examples */
export function monthlyInterestMonthlyRestPaise(
  principalPaise: number,
  annualRatePercent: string,
): number {
  if (principalPaise <= 0) return 0
  return new Decimal(principalPaise)
    .mul(annualRatePercent)
    .div(1200)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber()
}

export function approximateMonthlyInterestPaise(
  principalPaise: number,
  annualRatePercent: string,
  dayCount: DayCountConvention,
  daysInPeriod = 30,
): number {
  if (principalPaise <= 0) return 0
  const rate = new Decimal(annualRatePercent)
  const divisor = dayCount === 365 ? 36500 : 36000
  return new Decimal(principalPaise)
    .mul(rate)
    .mul(daysInPeriod)
    .div(divisor)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber()
}

export { isLeapYear }