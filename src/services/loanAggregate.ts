import type { LoanConfig, LoanSummary } from '../types/loan'

export interface CombinedLoanSummary {
  totalOriginalPrincipalPaise: number
  totalOutstandingPrincipalPaise: number
  totalMonthlyEmiPaise: number
  totalPrincipalRepaidPaise: number
  totalInterestPaidPaise: number
  totalFutureInterestPaise: number
  activeLoanCount: number
}

export function buildCombinedLoanSummary(
  entries: Array<{ loan: LoanConfig; summary: LoanSummary }>,
): CombinedLoanSummary {
  const active = entries.filter(
    ({ loan }) => loan.loanStatus !== 'archived' && loan.loanStatus !== 'closed',
  )
  return active.reduce(
    (total, { summary }) => ({
      totalOriginalPrincipalPaise:
        total.totalOriginalPrincipalPaise + summary.totalDisbursedPaise,
      totalOutstandingPrincipalPaise:
        total.totalOutstandingPrincipalPaise + summary.outstandingPrincipalPaise,
      totalMonthlyEmiPaise:
        total.totalMonthlyEmiPaise + summary.monthlyEmiPaise,
      totalPrincipalRepaidPaise:
        total.totalPrincipalRepaidPaise + summary.principalRepaidPaise,
      totalInterestPaidPaise:
        total.totalInterestPaidPaise + summary.totalInterestPaidPaise,
      totalFutureInterestPaise:
        total.totalFutureInterestPaise +
        (summary.estimatedFutureInterestPaise ?? 0),
      activeLoanCount: total.activeLoanCount + 1,
    }),
    {
      totalOriginalPrincipalPaise: 0,
      totalOutstandingPrincipalPaise: 0,
      totalMonthlyEmiPaise: 0,
      totalPrincipalRepaidPaise: 0,
      totalInterestPaidPaise: 0,
      totalFutureInterestPaise: 0,
      activeLoanCount: 0,
    },
  )
}
