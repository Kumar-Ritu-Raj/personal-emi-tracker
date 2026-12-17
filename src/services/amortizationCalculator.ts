import type { PeriodBreakdown } from '../types/loan'
import type { ReplayResult } from './loanReplay'
import type { ProjectionResult } from './loanProjection'

export function mergeAmortizationSchedule(
  replay: ReplayResult,
  projection: ProjectionResult,
): PeriodBreakdown[] {
  const historical = replay.periods.filter((p) => !p.isProjected)
  const projected = projection.schedule
  return [...historical, ...projected]
}

export function scheduleToCsv(rows: PeriodBreakdown[]): string {
  const header = [
    'Installment',
    'Due Date',
    'Opening',
    'Interest Accrued',
    'EMI',
    'Interest Paid',
    'Principal Paid',
    'Extra',
    'Closing',
    'Projected',
    'Rate %',
  ].join(',')
  const lines = rows.map((r) =>
    [
      r.installmentNumber,
      r.dueDate,
      r.openingPrincipalPaise / 100,
      r.interestAccruedPaise / 100,
      r.emiAmountPaise / 100,
      r.interestPaidPaise / 100,
      r.principalPaidPaise / 100,
      r.extraPaymentPaise / 100,
      r.closingPrincipalPaise / 100,
      r.isProjected ? 'yes' : 'no',
      r.annualRatePercent,
    ].join(','),
  )
  return [header, ...lines].join('\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}