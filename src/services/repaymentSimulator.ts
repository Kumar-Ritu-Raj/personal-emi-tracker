import type { EmiConfigChange, LoanConfig, RateChange } from '../types/loan'
import { replayLoan } from './loanReplay'
import { projectLoanClosure } from './loanProjection'
import type { Transaction } from '../types/loan'
import { toISODate } from './interestCalculator'
import { calculateEmiPaise, tenureMonthsForEmi } from './emiCalculator'

export type SimulatorScenario = 'reduceTenure' | 'reduceEmi'

export interface SimulatorInput {
  config: LoanConfig
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
  hypotheticalPrepaymentPaise: number
  prepaymentDate: string
  scenario: SimulatorScenario
  targetTenureMonths?: number
}

export interface SimulatorResult {
  current: {
    outstandingPaise: number
    closureDate: string | null
    remainingInstallments: number
    futureInterestPaise: number
  }
  after: {
    outstandingPaise: number
    closureDate: string | null
    remainingInstallments: number
    futureInterestPaise: number
    newEmiPaise: number | null
  }
  interestSavedPaise: number
  monthsSaved: number
}

export function simulatePrepayment(input: SimulatorInput): SimulatorResult {
  const baseReplay = replayLoan({
    config: input.config,
    rateHistory: input.rateHistory,
    emiConfigHistory: input.emiConfigHistory,
    transactions: input.transactions,
    asOfDate: input.prepaymentDate,
  })

  const baseProjection = projectLoanClosure(
    input.config,
    input.rateHistory,
    input.emiConfigHistory,
    baseReplay,
    input.prepaymentDate,
  )

  const hypotheticalTx: Transaction = {
    id: 'sim-extra',
    type: 'extra',
    date: input.prepaymentDate,
    amountPaise: input.hypotheticalPrepaymentPaise,
    notes: 'Simulation only',
  }

  const afterReplay = replayLoan({
    config: input.config,
    rateHistory: input.rateHistory,
    emiConfigHistory: input.emiConfigHistory,
    transactions: [...input.transactions, hypotheticalTx],
    asOfDate: input.prepaymentDate,
  })

  let simConfig = input.config
  let simEmiHistory = input.emiConfigHistory

  if (input.scenario === 'reduceEmi' && input.targetTenureMonths) {
    const newEmi = calculateEmiPaise(
      afterReplay.summary.outstandingPrincipalPaise,
      afterReplay.currentRatePercent,
      input.targetTenureMonths,
    )
    simConfig = { ...input.config, monthlyEmiPaise: newEmi }
    simEmiHistory = [
      ...input.emiConfigHistory,
      {
        id: 'sim-emi',
        effectiveDate: input.prepaymentDate,
        monthlyEmiPaise: newEmi,
      },
    ]
  }

  const afterProjection = projectLoanClosure(
    simConfig,
    input.rateHistory,
    simEmiHistory,
    afterReplay,
    input.prepaymentDate,
  )

  const monthsSaved = Math.max(
    0,
    baseProjection.remainingInstallments - afterProjection.remainingInstallments,
  )
  const interestSaved =
    baseProjection.totalFutureInterestPaise -
    afterProjection.totalFutureInterestPaise

  let newEmi: number | null = null
  if (input.scenario === 'reduceEmi' && input.targetTenureMonths) {
    newEmi = simConfig.monthlyEmiPaise
  } else if (input.scenario === 'reduceEmi') {
    const t = tenureMonthsForEmi(
      afterReplay.summary.outstandingPrincipalPaise,
      afterReplay.currentRatePercent,
      input.config.monthlyEmiPaise,
    )
    void t
    newEmi = input.config.monthlyEmiPaise
  }

  return {
    current: {
      outstandingPaise: baseReplay.summary.outstandingPrincipalPaise,
      closureDate: baseProjection.closureDate,
      remainingInstallments: baseProjection.remainingInstallments,
      futureInterestPaise: baseProjection.totalFutureInterestPaise,
    },
    after: {
      outstandingPaise: afterReplay.summary.outstandingPrincipalPaise,
      closureDate: afterProjection.closureDate,
      remainingInstallments: afterProjection.remainingInstallments,
      futureInterestPaise: afterProjection.totalFutureInterestPaise,
      newEmiPaise: input.scenario === 'reduceEmi' ? newEmi : null,
    },
    interestSavedPaise: Math.max(0, interestSaved),
    monthsSaved,
  }
}

export function defaultPrepaymentDate(): string {
  return toISODate(new Date())
}

function transactionOrder(a: Transaction, b: Transaction): number {
  const d = a.date.localeCompare(b.date)
  if (d !== 0) return d
  const aCreated = a.createdAt ? Date.parse(a.createdAt) : Number.NaN
  const bCreated = b.createdAt ? Date.parse(b.createdAt) : Number.NaN
  if (Number.isFinite(aCreated) && Number.isFinite(bCreated) && aCreated !== bCreated) {
    return aCreated - bCreated
  }
  const priority = (t: Transaction) => {
    if (t.type === 'balanceReconciliation') return 0
    if (t.type === 'interestAdjustment') return 1
    if (t.type === 'emi') return 2
    return 3
  }
  const p = priority(a) - priority(b)
  if (p !== 0) return p
  return a.id.localeCompare(b.id)
}

function transactionsStrictlyBefore(
  all: Transaction[],
  target: Transaction,
): Transaction[] {
  return all.filter((t) => t.id !== target.id && transactionOrder(t, target) < 0)
}

/**
 * Estimated interest you avoid from this prepayment date until the last EMI / loan closure,
 * same EMI and rate: total projected bank interest (capitalized) without this payment minus with it.
 * Display only — does not change stored balances.
 */
export function interestSavedForExtraPayment(
  config: LoanConfig,
  rateHistory: RateChange[],
  emiConfigHistory: EmiConfigChange[],
  transactions: Transaction[],
  extraId: string,
): number | null {
  const extra = transactions.find((t) => t.id === extraId && t.type === 'extra')
  if (!extra || extra.type !== 'extra' || extra.amountPaise <= 0) return null

  const beforeTxs = transactionsStrictlyBefore(transactions, extra)
  const withTxs = [...beforeTxs, extra]

  const replayBefore = replayLoan({
    config,
    rateHistory,
    emiConfigHistory,
    transactions: beforeTxs,
    asOfDate: extra.date,
  })
  const replayAfter = replayLoan({
    config,
    rateHistory,
    emiConfigHistory,
    transactions: withTxs,
    asOfDate: extra.date,
  })

  const projBefore = projectLoanClosure(
    config,
    rateHistory,
    emiConfigHistory,
    replayBefore,
    extra.date,
  )
  const projAfter = projectLoanClosure(
    config,
    rateHistory,
    emiConfigHistory,
    replayAfter,
    extra.date,
  )

  if (projBefore.insufficientEmi || projAfter.insufficientEmi) return null

  return Math.max(
    0,
    projBefore.totalFutureInterestPaise - projAfter.totalFutureInterestPaise,
  )
}