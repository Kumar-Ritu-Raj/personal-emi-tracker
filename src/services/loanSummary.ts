import type {
  EmiConfigChange,
  LoanConfig,
  LoanSummary,
  RateChange,
  Transaction,
} from '../types/loan'
import { parseISO, differenceInCalendarDays } from 'date-fns'
import {
  approximateMonthlyInterestPaise,
  monthlyInterestMonthlyRestPaise,
} from './interestCalculator'
import { replayLoan } from './loanReplay'
import { projectLoanClosure } from './loanProjection'

export function buildLoanSummary(
  config: LoanConfig,
  rateHistory: RateChange[],
  emiConfigHistory: EmiConfigChange[],
  transactions: Transaction[],
): LoanSummary {
  const asOf = new Date().toISOString().slice(0, 10)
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
  const totalDisbursed = replay.summary.totalDisbursedPaise
  const principalRepaid = totalDisbursed - outstanding
  const principalRepaidPercent =
    totalDisbursed > 0
      ? Math.max(0, Math.min(100, (principalRepaid / totalDisbursed) * 100))
      : 0
  const principalRemainingPercent = Math.max(0, 100 - principalRepaidPercent)

  const bank = replay.summary.lastBankOutstandingPaise
  const diff =
    bank != null ? outstanding - bank : null

  const remainingMonths =
    projection.remainingInstallments > 0
      ? projection.remainingInstallments
      : null
  const finalClosure = projection.closureDate
  const remainingDays =
    finalClosure != null
      ? Math.max(0, differenceInCalendarDays(parseISO(finalClosure), parseISO(asOf)))
      : null

  const baselineReplay = replayLoan({
    config,
    rateHistory,
    emiConfigHistory: [],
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
  const interestSaved = Math.max(
    0,
    baselineProj.totalFutureInterestPaise - withExtraProj.totalFutureInterestPaise,
  )
  const monthsSaved = Math.max(
    0,
    baselineProj.remainingInstallments - withExtraProj.remainingInstallments,
  )
  const monthlyInterestPaise =
    config.interestMethod === 'monthlyRest'
      ? monthlyInterestMonthlyRestPaise(outstanding, replay.currentRatePercent)
      : approximateMonthlyInterestPaise(
          outstanding,
          replay.currentRatePercent,
          config.dayCountConvention,
          30,
        )

  return {
    asOfDate: asOf,
    originalPrincipalPaise: config.originalPrincipalPaise,
    outstandingPrincipalPaise: outstanding,
    principalRepaidPaise: principalRepaid,
    principalRepaidPercent,
    principalRemainingPercent,
    principalReductionFromNextEmiPaise: Math.max(
      0,
      replay.currentEmiPaise - monthlyInterestPaise,
    ),
    totalInterestPaidPaise: replay.summary.totalInterestPaidPaise,
    totalInterestChargedPaise: replay.summary.totalInterestChargedPaise,
    totalExtraPaymentsPaise: replay.summary.totalExtraPaymentsPaise,
    totalDisbursedPaise: totalDisbursed,
    currentAnnualRatePercent: replay.currentRatePercent,
    monthlyEmiPaise: replay.currentEmiPaise,
    monthlyInterestPaise,
    unpaidInterestPaise: replay.summary.unpaidInterestPaise,
    bankOutstandingPaise: bank,
    calculatedVsBankDiffPaise: diff,
    insufficientEmi: projection.insufficientEmi,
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