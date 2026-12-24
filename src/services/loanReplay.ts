import { addMonths, isAfter, isBefore } from 'date-fns'
import type {
  EmiConfigChange,
  LedgerEntry,
  LoanConfig,
  PeriodBreakdown,
  RateChange,
  Transaction,
} from '../types/loan'
import {
  accrueInterestForMethodPaise,
  parseISODate,
  toISODate,
  monthlyInterestMonthlyRestPaise,
} from './interestCalculator'

export interface ReplayInput {
  config: LoanConfig
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
  asOfDate?: string
}

export interface ReplayResult {
  summary: {
    outstandingPrincipalPaise: number
    totalInterestPaidPaise: number
    totalInterestChargedPaise: number
    totalPrincipalPaidPaise: number
    totalExtraPaymentsPaise: number
    totalDisbursedPaise: number
    unpaidInterestPaise: number
    lastBankOutstandingPaise: number | null
    lastBankReconciliationDate: string | null
  }
  ledger: LedgerEntry[]
  periods: PeriodBreakdown[]
  currentRatePercent: string
  currentEmiPaise: number
}

type TimelineEvent =
  | { kind: 'tx'; date: string; tx: Transaction; order: number }
  | { kind: 'end'; date: string }

function sortedRates(
  config: LoanConfig,
  rateHistory: RateChange[],
  transactions: Transaction[],
): RateChange[] {
  const transactionRates = transactions
    .filter((tx) => tx.type === 'rateChange')
    .map((tx) => ({
      id: tx.id,
      effectiveDate: tx.date,
      annualRatePercent: tx.annualRatePercent,
    }))

  return [
    {
      id: 'initial',
      effectiveDate: config.loanStartDate,
      annualRatePercent: config.annualInterestRatePercent,
    },
    ...[...rateHistory, ...transactionRates].sort((a, b) =>
      a.effectiveDate.localeCompare(b.effectiveDate),
    ),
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
  const sorted = [...emiHistory].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  for (const e of sorted) {
    if (e.effectiveDate <= iso) emi = e.monthlyEmiPaise
  }
  return emi
}

function transactionPriority(tx: Transaction): number {
  if (tx.type === 'balanceReconciliation') return 0
  if (tx.type === 'rateChange') return 1
  if (tx.type === 'interestCharged' || tx.type === 'interestCapitalized') return 2
  if (tx.type === 'interestAdjustment') return 3
  if (tx.type === 'emi') return 4
  if (tx.type === 'extra') return 5
  if (tx.type === 'loanDisbursement') return 6
  return 7
}

function activeReversedIds(transactions: Transaction[]): Set<string> {
  const reversals = transactions.filter((tx) => tx.type === 'transactionReversal')
  const reversalIds = new Set(reversals.map((tx) => tx.id))
  const reversedReversalIds = new Set(
    reversals
      .filter((tx) => reversalIds.has(tx.reversesTransactionId))
      .map((tx) => tx.reversesTransactionId),
  )
  return new Set(
    reversals
      .filter((tx) => !reversedReversalIds.has(tx.id))
      .map((tx) => tx.reversesTransactionId),
  )
}

export function replayLoan(input: ReplayInput): ReplayResult {
  const asOf = input.asOfDate ?? toISODate(new Date())
  const rates = sortedRates(input.config, input.rateHistory, input.transactions)
  const config = input.config
  const dayCount = config.dayCountConvention

  let principal = config.originalPrincipalPaise
  let unpaidInterest = 0
  let totalInterestPaid = 0
  let totalInterestCharged = 0
  let totalPrincipalPaid = 0
  let totalExtra = 0
  let totalDisbursed = config.originalPrincipalPaise
  let lastAccrualDate = parseISODate(config.loanStartDate)
  let lastBank: number | null = null
  let lastBankDate: string | null = null

  const ledger: LedgerEntry[] = [
    {
      date: config.loanStartDate,
      type: 'opening',
      description: 'Loan disbursement',
      amountPaise: config.originalPrincipalPaise,
      interestPaise: 0,
      principalPaise: config.originalPrincipalPaise,
      closingPrincipalPaise: principal,
      openingPrincipalPaise: 0,
      principalReductionPaise: 0,
    },
  ]

  const reversedIds = activeReversedIds(input.transactions)
  const txs = input.transactions
    .filter(
      (tx) =>
        tx.type !== 'emiConfigChange' &&
        tx.type !== 'transactionReversal' &&
        !reversedIds.has(tx.id),
    )
    .sort((a, b) => {
      const d = a.date.localeCompare(b.date)
      if (d !== 0) return d
      const p = transactionPriority(a) - transactionPriority(b)
      if (p !== 0) return p
      return a.id.localeCompare(b.id)
    })

  const events: TimelineEvent[] = txs.map((tx, i) => ({
    kind: 'tx',
    date: tx.date,
    tx,
    order: i,
  }))
  events.push({ kind: 'end', date: asOf })
  events.sort((a, b) => {
    const d = a.date.localeCompare(b.date)
    if (d !== 0) return d
    if (a.kind === 'end') return 1
    if (b.kind === 'end') return -1
    return (a as { order: number }).order - (b as { order: number }).order
  })

  const accrueTo = (targetIso: string): number => {
    const target = parseISODate(targetIso)
    if (target <= lastAccrualDate) return 0
    const rate = rateAt(toISODate(lastAccrualDate), rates)
    const interest = accrueInterestForMethodPaise(
      principal,
      rate,
      lastAccrualDate,
      target,
      dayCount,
      config.interestMethod,
    )
    if (interest > 0) {
      unpaidInterest += interest
      ledger.push({
        date: targetIso,
        type: 'accrual',
        description: 'Interest accrued',
        amountPaise: interest,
        interestPaise: interest,
        principalPaise: 0,
        closingPrincipalPaise: principal,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: principal,
        interestAccruedPaise: interest,
        principalReductionPaise: 0,
      })
    }
    lastAccrualDate = target
    return interest
  }

  for (const ev of events) {
    if (ev.kind === 'end') {
      accrueTo(ev.date)
      break
    }
    const tx = ev.tx
    const openingPrincipal = principal
    const rate = tx.applicableAnnualRatePercent ?? rateAt(tx.date, rates)

    if (tx.type === 'balanceReconciliation') {
      accrueTo(tx.date)
      const calc = principal
      principal = Math.max(0, tx.bankOutstandingPaise)
      unpaidInterest = 0
      lastAccrualDate = parseISODate(tx.date)
      lastBank = tx.bankOutstandingPaise
      lastBankDate = tx.date
      const diff = calc - principal
      ledger.push({
        date: tx.date,
        type: 'balanceReconciliation',
        description: tx.notes ?? 'Bank balance reconciliation',
        amountPaise: diff,
        interestPaise: 0,
        principalPaise: -diff,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestPaidPaise: 0,
        principalReductionPaise: Math.max(0, diff),
      })
      continue
    }

    if (tx.type === 'interestCharged') {
      const engineAccrued = accrueTo(tx.date)
      const replaceAccrual = tx.replaceAccrual === true
      if (replaceAccrual) {
        unpaidInterest = Math.max(0, unpaidInterest - engineAccrued)
      }
      unpaidInterest += tx.amountPaise
      totalInterestCharged += tx.amountPaise
      let principalIncrease = 0
      if (tx.capitalized === true) {
        principalIncrease = tx.amountPaise
        principal += principalIncrease
        unpaidInterest = Math.max(0, unpaidInterest - principalIncrease)
      }
      ledger.push({
        date: tx.date,
        type: 'interestCharged',
        description: tx.notes ?? 'Bank interest charged',
        amountPaise: tx.amountPaise,
        interestPaise: tx.amountPaise,
        principalPaise: principalIncrease > 0 ? -principalIncrease : 0,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestAccruedPaise: tx.amountPaise,
        interestPaidPaise: 0,
        principalReductionPaise: 0,
        replacedAccrualPaise: replaceAccrual ? engineAccrued : 0,
      })
      continue
    }

    if (tx.type === 'interestCapitalized') {
      const engineAccrued = accrueTo(tx.date)
      if (tx.replaceAccrual === true) {
        unpaidInterest = Math.max(0, unpaidInterest - engineAccrued)
      }
      principal += tx.amountPaise
      unpaidInterest = Math.max(0, unpaidInterest - tx.amountPaise)
      totalInterestCharged += tx.amountPaise
      ledger.push({
        date: tx.date,
        type: 'interestCapitalized',
        description: tx.notes ?? 'Bank interest capitalized',
        amountPaise: tx.amountPaise,
        interestPaise: tx.amountPaise,
        principalPaise: -tx.amountPaise,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestAccruedPaise: tx.amountPaise,
        interestPaidPaise: 0,
        principalReductionPaise: 0,
        replacedAccrualPaise: tx.replaceAccrual === true ? engineAccrued : 0,
      })
      continue
    }

    if (tx.type === 'interestAdjustment') {
      const engineAccrued = accrueTo(tx.date)
      if (tx.replaceAccrual !== false) {
        unpaidInterest = Math.max(0, unpaidInterest - engineAccrued)
      }
      principal += tx.amountPaise
      unpaidInterest = Math.max(0, unpaidInterest - tx.amountPaise)
      totalInterestCharged += tx.amountPaise
      ledger.push({
        date: tx.date,
        type: 'interestAdjustment',
        description: tx.notes ?? 'Bank interest capitalized',
        amountPaise: tx.amountPaise,
        interestPaise: tx.amountPaise,
        principalPaise: -tx.amountPaise,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestAccruedPaise: tx.amountPaise,
        interestPaidPaise: 0,
        principalReductionPaise: 0,
        replacedAccrualPaise: tx.replaceAccrual !== false ? engineAccrued : 0,
      })
      continue
    }

    if (tx.type === 'emi') {
      accrueTo(tx.date)
      const paymentPaise = tx.status === 'missed' ? 0 : tx.amountPaise
      const interestPaid = Math.min(paymentPaise, unpaidInterest)
      unpaidInterest = Math.max(0, unpaidInterest - interestPaid)
      const principalPaid = Math.min(
        Math.max(0, paymentPaise - interestPaid),
        principal,
      )
      principal = Math.max(0, principal - principalPaid)
      totalInterestPaid += interestPaid
      totalPrincipalPaid += principalPaid
      ledger.push({
        date: tx.date,
        type: 'emi',
        description: tx.notes ?? `EMI (${tx.status})`,
        amountPaise: paymentPaise,
        interestPaise: interestPaid,
        principalPaise: principalPaid,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestAccruedPaise: 0,
        interestPaidPaise: interestPaid,
        principalReductionPaise: principalPaid,
      })
      continue
    }

    if (tx.type === 'extra') {
      accrueTo(tx.date)
      const principalPaid = Math.min(tx.amountPaise, principal)
      principal = Math.max(0, principal - principalPaid)
      totalExtra += tx.amountPaise
      totalPrincipalPaid += principalPaid
      ledger.push({
        date: tx.date,
        type: 'extra',
        description: tx.notes ?? 'Extra payment',
        amountPaise: tx.amountPaise,
        interestPaise: 0,
        principalPaise: principalPaid,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestPaidPaise: 0,
        principalReductionPaise: principalPaid,
      })
      continue
    }

    if (tx.type === 'loanDisbursement') {
      accrueTo(tx.date)
      principal += tx.amountPaise
      totalDisbursed += tx.amountPaise
      ledger.push({
        date: tx.date,
        type: 'loanDisbursement',
        description: tx.notes ?? 'Additional loan disbursement',
        amountPaise: tx.amountPaise,
        interestPaise: 0,
        principalPaise: tx.amountPaise,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: rate,
        openingPrincipalPaise: openingPrincipal,
        interestPaidPaise: 0,
        principalReductionPaise: 0,
      })
      continue
    }

    if (tx.type === 'rateChange') {
      accrueTo(tx.date)
      ledger.push({
        date: tx.date,
        type: 'rateChange',
        description: tx.notes ?? `Interest rate changed to ${tx.annualRatePercent}%`,
        amountPaise: 0,
        interestPaise: 0,
        principalPaise: 0,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        applicableAnnualRatePercent: tx.annualRatePercent,
        openingPrincipalPaise: openingPrincipal,
        interestPaidPaise: 0,
        principalReductionPaise: 0,
      })
    }
  }

  const periods = buildHistoricalPeriods(config, rates, input.emiConfigHistory, ledger, asOf)
  const currentRate = rateAt(asOf, rates)
  const currentEmi = emiAt(asOf, config, input.emiConfigHistory)

  return {
    summary: {
      outstandingPrincipalPaise: principal,
      totalInterestPaidPaise: totalInterestPaid,
      totalInterestChargedPaise: totalInterestCharged,
      totalPrincipalPaidPaise: totalPrincipalPaid,
      totalExtraPaymentsPaise: totalExtra,
      totalDisbursedPaise: totalDisbursed,
      unpaidInterestPaise: unpaidInterest,
      lastBankOutstandingPaise: lastBank,
      lastBankReconciliationDate: lastBankDate,
    },
    ledger,
    periods,
    currentRatePercent: currentRate,
    currentEmiPaise: currentEmi,
  }
}

function buildHistoricalPeriods(
  config: LoanConfig,
  rates: RateChange[],
  emiHistory: EmiConfigChange[],
  ledger: LedgerEntry[],
  asOf: string,
): PeriodBreakdown[] {
  const periods: PeriodBreakdown[] = []
  let due = parseISODate(config.nextEmiDate)
  const start = parseISODate(config.loanStartDate)
  if (isBefore(due, start)) due = addMonths(start, 1)

  let n = 1
  let cursor = start
  while (n <= 360 && toISODate(cursor) <= asOf) {
    const periodEnd = due
    const periodStart = cursor
    const rate = rateAt(toISODate(periodStart), rates)
    const opening = findBalanceBefore(ledger, toISODate(periodStart))
    const entriesInPeriod = ledger.filter(
      (l) =>
        l.date >= toISODate(periodStart) &&
        l.date <= toISODate(periodEnd) &&
        l.type !== 'opening',
    )
    const engineAccrued = entriesInPeriod
      .filter((l) => l.type === 'accrual')
      .reduce((s, l) => s + l.interestPaise, 0)
    const replacedAccrued = entriesInPeriod.reduce(
      (s, l) => s + (l.replacedAccrualPaise ?? 0),
      0,
    )
    const actualCharged = entriesInPeriod
      .filter(
        (l) =>
          l.type === 'interestCharged' ||
          l.type === 'interestCapitalized' ||
          l.type === 'interestAdjustment',
      )
      .reduce((s, l) => s + l.interestPaise, 0)
    const interestAccrued = Math.max(0, engineAccrued - replacedAccrued) + actualCharged
    const emiRows = entriesInPeriod.filter((l) => l.type === 'emi')
    const extra = entriesInPeriod
      .filter((l) => l.type === 'extra')
      .reduce((s, l) => s + l.amountPaise, 0)
    const interestPaid = emiRows.reduce(
      (s, l) => s + (l.interestPaidPaise ?? l.interestPaise),
      0,
    )
    const principalPaid =
      emiRows.reduce((s, l) => s + l.principalPaise, 0) +
      entriesInPeriod
        .filter((l) => l.type === 'extra')
        .reduce((s, l) => s + l.principalPaise, 0)
    const closing = findBalanceOnOrBefore(ledger, toISODate(periodEnd))

    periods.push({
      installmentNumber: n,
      dueDate: toISODate(periodEnd),
      periodStart: toISODate(periodStart),
      periodEnd: toISODate(periodEnd),
      openingPrincipalPaise: opening,
      interestAccruedPaise: interestAccrued,
      emiAmountPaise: emiAt(toISODate(periodEnd), config, emiHistory),
      interestPaidPaise: interestPaid,
      principalPaidPaise: principalPaid,
      extraPaymentPaise: extra,
      closingPrincipalPaise: closing,
      isProjected: false,
      annualRatePercent: rate,
    })

    cursor = addMonths(periodStart, 1)
    due = addMonths(due, 1)
    n++
    if (isAfter(cursor, parseISODate(asOf))) break
  }
  return periods
}

function findBalanceBefore(ledger: LedgerEntry[], iso: string): number {
  let bal = ledger[0]?.closingPrincipalPaise ?? 0
  for (const l of ledger) {
    if (l.date < iso) bal = l.closingPrincipalPaise
    else break
  }
  return bal
}

function findBalanceOnOrBefore(ledger: LedgerEntry[], iso: string): number {
  let bal = ledger[0]?.closingPrincipalPaise ?? 0
  for (const l of ledger) {
    if (l.date <= iso) bal = l.closingPrincipalPaise
  }
  return bal
}

export function monthlyInterestNow(replay: ReplayResult): number {
  return monthlyInterestMonthlyRestPaise(
    replay.summary.outstandingPrincipalPaise,
    replay.currentRatePercent,
  )
}
