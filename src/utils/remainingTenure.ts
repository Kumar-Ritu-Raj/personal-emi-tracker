import type { LoanSummary } from '../types/loan'

export interface RemainingTenureDisplay {
  headline: string
  detail: string
}

export function formatRemainingMonths(months: number | null): string {
  if (months == null || months <= 0) return '—'

  const years = Math.floor(months / 12)
  const remainingMonths = months % 12
  const parts: string[] = []

  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'year' : 'years'}`)
  }
  if (remainingMonths > 0 || years === 0) {
    parts.push(
      `${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`,
    )
  }

  return parts.join(' ')
}

/** Years + months from EMI count; detail shows EMIs and calendar days to closure */
export function formatRemainingTenure(summary: LoanSummary): RemainingTenureDisplay {
  const emis = summary.remainingMonths
  if (summary.insufficientEmi || emis == null || emis <= 0) {
    return { headline: '—', detail: '' }
  }

  const emiLabel = `${emis} ${emis === 1 ? 'EMI' : 'EMIs'}`
  const days = summary.remainingDays
  const daysLabel =
    days != null
      ? `${days.toLocaleString('en-IN')} ${days === 1 ? 'day' : 'days'} (to closure date)`
      : ''

  return {
    headline: formatRemainingMonths(emis),
    detail: [emiLabel, daysLabel].filter(Boolean).join(' · '),
  }
}