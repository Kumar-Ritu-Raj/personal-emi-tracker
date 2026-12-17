import type { LoanSummary } from '../types/loan'

export interface RemainingTenureDisplay {
  headline: string
  detail: string
}

/** Years + months from EMI count; detail shows EMIs and calendar days to closure */
export function formatRemainingTenure(summary: LoanSummary): RemainingTenureDisplay {
  const emis = summary.remainingMonths
  if (summary.insufficientEmi || emis == null || emis <= 0) {
    return { headline: '—', detail: '' }
  }

  const years = Math.floor(emis / 12)
  const months = emis % 12
  const parts: string[] = []
  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'year' : 'years'}`)
  }
  if (months > 0 || years === 0) {
    parts.push(`${months} ${months === 1 ? 'month' : 'months'}`)
  }

  const emiLabel = `${emis} ${emis === 1 ? 'EMI' : 'EMIs'}`
  const days = summary.remainingDays
  const daysLabel =
    days != null
      ? `${days.toLocaleString('en-IN')} ${days === 1 ? 'day' : 'days'} (to closure date)`
      : ''

  return {
    headline: parts.join(' '),
    detail: [emiLabel, daysLabel].filter(Boolean).join(' · '),
  }
}