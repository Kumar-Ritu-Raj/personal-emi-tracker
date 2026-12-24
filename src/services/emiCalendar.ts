import type {
  LoanConfig,
  LoanSummary,
  Transaction,
} from '../types/loan'

export type EmiCalendarStatus =
  | 'Upcoming'
  | 'Due today'
  | 'Paid'
  | 'Overdue'
  | 'Partially paid'

export interface EmiCalendarRow {
  loan: LoanConfig
  summary: LoanSummary
  payment: Transaction | undefined
  status: EmiCalendarStatus
  remainingPaise: number
}

export function buildEmiCalendar(
  entries: Array<{ loan: LoanConfig; summary: LoanSummary }>,
  transactions: Transaction[],
  today: string,
): EmiCalendarRow[] {
  return entries
    .filter(
      ({ loan }) =>
        loan.loanStatus !== 'archived' && loan.loanStatus !== 'closed',
    )
    .map(({ loan, summary }) => {
      const payment = transactions.find(
        (tx) =>
          tx.loanId === loan.id &&
          tx.type === 'emi' &&
          tx.date === loan.nextEmiDate,
      )
      let status: EmiCalendarStatus
      if (payment?.type === 'emi') {
        status = payment.status === 'partial' ? 'Partially paid' : 'Paid'
      } else if (loan.nextEmiDate < today) {
        status = 'Overdue'
      } else if (loan.nextEmiDate === today) {
        status = 'Due today'
      } else {
        status = 'Upcoming'
      }
      const remainingPaise =
        payment?.type === 'emi' && payment.status === 'partial'
          ? Math.max(0, summary.monthlyEmiPaise - payment.amountPaise)
          : 0
      return { loan, summary, payment, status, remainingPaise }
    })
    .sort((a, b) => a.loan.nextEmiDate.localeCompare(b.loan.nextEmiDate))
}
