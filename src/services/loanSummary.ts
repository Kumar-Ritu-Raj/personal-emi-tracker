import type {
  EmiConfigChange,
  LoanConfig,
  LoanSummary,
  RateChange,
  Transaction,
} from '../types/loan'
import { parseISO, addMonths, differenceInCalendarDays } from 'date-fns'
import { tenureMonthsForEmi } from './emiCalculator'
import { monthlyInterestMonthlyRestPaise, toISODate } from './interestCalculator'
import { replayLoan } from './loanReplay'
import { projectLoanClosure } from './loanProjection'
import { interestSavedForExtraPayment } from './repaymentSimulator'

export function buildLoanSummary(
  config: LoanConfig,
  rateHistory: RateChange[],
  emiConfigHistory: EmiConfigChange[],
  transactions: Transaction[],
): LoanSummary {
  const asOf = toISODate(new Date())
  const replay = replayLoan({
    config,
    rateHistory,
    emiConfigHistory,
    transactions,
    asOfDate: asOf,
  })
  const projection = projectLoanClosure(
    config,
    rateHistory,
    emiConfigHistory,
    replay,
    asOf,
  )

  const outstanding = replay.summary.outstandingPrincipalPaise
  const principalRepaid = config.originalPrincipalPaise - outstanding
  const principalRepaidPercent =
    config.originalPrincipalPaise > 0
      ? (principalRepaid / config.originalPrincipalPaise) * 100
      : 0

  const bank = replay.summary.lastBankOutstandingPaise
  const diff =
    bank != null ? outstanding - bank : null

  const formulaMonths = tenureMonthsForEmi(
    outstanding,
    replay.currentRatePercent,
    replay.currentEmiPaise,
  )
  const insufficientTenure = formulaMonths == null
  const remainingMonths =
    insufficientTenure || !formulaMonths || formulaMonths <= 0
      ? null
      : formulaMonths
  let nextDue = parseISO(config.nextEmiDate)
  const asOfDate = parseISO(asOf)
  while (nextDue < asOfDate) {
    nextDue = addMonths(nextDue, 1)
  }
  const closureFromFormula =
    remainingMonths != null
      ? toISODate(addMonths(nextDue, Math.max(0, remainingMonths - 1)))
      : null
  const finalClosure = closureFromFormula ?? projection.closureDate
  const remainingDays =
    finalClosure != null
      ? Math.max(0, differenceInCalendarDays(parseISO(finalClosure), parseISO(asOf)))
      : null

  const interestSaved = transactions.reduce((total, transaction) => {
    if (transaction.type !== 'extra' || !transaction.id) return total
    return (
      total +
      (interestSavedForExtraPayment(
        config,
        rateHistory,
        emiConfigHistory,
        transactions,
        transaction.id,
      ) ?? 0)
    )
  }, 0)
  const baselineReplay = replayLoan({
    config,
    rateHistory,
    emiConfigHistory,
    transactions: transactions.filter((t) => t.type !== 'extra'),
    asOfDate: asOf,
  })
  const baselineProj = projectLoanClosure(
    config,
    rateHistory,
    emiConfigHistory,
    baselineReplay,
    asOf,
  )
  const withExtraProj = projection
  const monthsSaved = Math.max(
    0,
    baselineProj.remainingInstallments - withExtraProj.remainingInstallments,
  )

  return {
    asOfDate: asOf,
    originalPrincipalPaise: config.originalPrincipalPaise,
    outstandingPrincipalPaise: outstanding,
    principalRepaidPaise: principalRepaid,
    principalRepaidPercent,
    totalInterestPaidPaise: replay.summary.totalInterestPaidPaise,
    totalExtraPaymentsPaise: replay.summary.totalExtraPaymentsPaise,
    currentAnnualRatePercent: replay.currentRatePercent,
    monthlyEmiPaise: replay.currentEmiPaise,
    monthlyInterestPaise: monthlyInterestMonthlyRestPaise(
      outstanding,
      replay.currentRatePercent,
    ),
    unpaidInterestPaise: replay.summary.unpaidInterestPaise,
    bankOutstandingPaise: bank,
    calculatedVsBankDiffPaise: diff,
    insufficientEmi: projection.insufficientEmi || insufficientTenure,
    closureDate: finalClosure,
    remainingMonths,
    remainingDays,
    remainingInstallments: remainingMonths,
    estimatedFutureInterestPaise: projection.insufficientEmi
      ? null
      : projection.totalFutureInterestPaise,
    estimatedFutureRepaymentPaise: projection.insufficientEmi
      ? null
      : projection.totalFutureRepaymentPaise,
    totalPrepaymentInterestSavedPaise: interestSaved,
    monthsSaved,
  }
}