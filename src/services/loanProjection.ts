import { addMonths } from 'date-fns'
import type {
  EmiConfigChange,
  LoanConfig,
  PeriodBreakdown,
  ProjectionResult,
  RateChange,
} from '../types/loan'
import { monthlyInterestMonthlyRestPaise, parseISODate, toISODate } from './interestCalculator'
import { tenureMonthsForEmi } from './emiCalculator'
import type { ReplayResult } from './loanReplay'

export type { ProjectionResult }

function sortedRates(config: LoanConfig, rateHistory: RateChange[]): RateChange[] {
  return [
    {
      id: 'initial',
      effectiveDate: config.loanStartDate,
      annualRatePercent: config.annualInterestRatePercent,
    },
    ...[...rateHistory].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)),
  ]
}

function rateAt(iso: string, rates: RateChange[]): string {
  let current = rates[0]?.annualRatePercent ?? '0'
  for (const r of rates) {
    if (r.effectiveDate <= iso) current = r.annualRatePercent
    else break
  }
  return current
}

function emiAt(iso: string, config: LoanConfig, emiHistory: EmiConfigChange[]): number {
  let emi = config.monthlyEmiPaise
  for (const e of [...emiHistory].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))) {
    if (e.effectiveDate <= iso) emi = e.monthlyEmiPaise
  }
  return emi
}

const MAX_MONTHS = 600

/**
 * Forward projection: each month bank interest is capitalized (principal up), then full EMI
 * reduces principal — same model as payment replay.
 */
export function projectLoanClosure(
  config: LoanConfig,
  rateHistory: RateChange[],
  emiConfigHistory: EmiConfigChange[],
  replay: ReplayResult,
  fromDate?: string,
): ProjectionResult {
  const rates = sortedRates(config, rateHistory)
  const startIso = fromDate ?? toISODate(new Date())
  let principal = replay.summary.outstandingPrincipalPaise
  const lastAccrual = parseISODate(startIso)

  let totalFutureInterest = 0
  let totalFutureRepayment = 0
  let installments = 0
  let closureDate: string | null = null
  let insufficientEmi = false

  const schedule: PeriodBreakdown[] = []
  let due = parseISODate(config.nextEmiDate)
  while (due < lastAccrual) due = addMonths(due, 1)
  const firstProjectedDue = due

  let n = (replay.periods.filter((p) => !p.isProjected).length || 0) + 1

  for (let i = 0; i < MAX_MONTHS && principal > 0; i++) {
    const periodEnd = due
    if (periodEnd <= lastAccrual) {
      due = addMonths(due, 1)
      continue
    }

    const rate = rateAt(toISODate(periodEnd), rates)
    const emi = emiAt(toISODate(periodEnd), config, emiConfigHistory)
    const opening = principal
    const interestCap = monthlyInterestMonthlyRestPaise(opening, rate)

    if (emi <= interestCap && opening > 0) {
      insufficientEmi = true
      break
    }

    principal += interestCap
    const principalPaid = Math.min(emi, principal)
    principal = Math.max(0, principal - principalPaid)

    totalFutureInterest += interestCap
    totalFutureRepayment += principalPaid
    installments++

    schedule.push({
      installmentNumber: n++,
      dueDate: toISODate(periodEnd),
      periodStart: toISODate(lastAccrual),
      periodEnd: toISODate(periodEnd),
      openingPrincipalPaise: opening,
      interestAccruedPaise: interestCap,
      emiAmountPaise: emi,
      interestPaidPaise: interestCap,
      principalPaidPaise: principalPaid,
      extraPaymentPaise: 0,
      closingPrincipalPaise: principal,
      isProjected: true,
      annualRatePercent: rate,
    })

    due = addMonths(due, 1)

    if (principal <= 0) {
      closureDate = toISODate(periodEnd)
      break
    }
  }

  if (principal > 0 && !insufficientEmi && installments >= MAX_MONTHS) {
    insufficientEmi = true
  }

  const rateNow = rateAt(startIso, rates)
  const emiNow = emiAt(startIso, config, emiConfigHistory)
  const formulaMonths = tenureMonthsForEmi(
    replay.summary.outstandingPrincipalPaise,
    rateNow,
    emiNow,
  )

  if (
    !insufficientEmi &&
    formulaMonths != null &&
    formulaMonths > 0 &&
    Math.abs(formulaMonths - installments) > 2
  ) {
    installments = formulaMonths
    closureDate = toISODate(
      addMonths(firstProjectedDue, Math.max(0, formulaMonths - 1)),
    )
  }

  return {
    closureDate,
    remainingInstallments: installments,
    totalFutureInterestPaise: totalFutureInterest,
    totalFutureRepaymentPaise: totalFutureRepayment,
    insufficientEmi,
    schedule,
  }
}