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
  accrueInterestPaise,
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
    totalPrincipalPaidPaise: number
    totalExtraPaymentsPaise: number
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
  const sorted = [...emiHistory].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  for (const e of sorted) {
    if (e.effectiveDate <= iso) emi = e.monthlyEmiPaise
  }
  return emi
}

export function replayLoan(input: ReplayInput): ReplayResult {
  const asOf = input.asOfDate ?? toISODate(new Date())
  const rates = sortedRates(input.config, input.rateHistory)
  const config = input.config
  const dayCount = config.dayCountConvention

  let principal = config.originalPrincipalPaise
  let unpaidInterest = 0
  let totalInterestPaid = 0
  let totalPrincipalPaid = 0
  let totalExtra = 0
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
    },
  ]

  const txs = [...input.transactions].sort((a, b) => {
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

  const accrueTo = (targetIso: string) => {
    const target = parseISODate(targetIso)
    if (target <= lastAccrualDate) return

    let cursor = lastAccrualDate
    while (cursor < target) {
      const cursorIso = toISODate(cursor)
      const rate = rateAt(cursorIso, rates)
      let segmentEnd = target

      for (const change of rates) {
        if (change.effectiveDate > cursorIso && change.effectiveDate < toISODate(segmentEnd)) {
          segmentEnd = parseISODate(change.effectiveDate)
          break
        }
      }

      const interest = accrueInterestPaise(
        principal,
        rate,
        cursor,
        segmentEnd,
        dayCount,
      )
      if (interest > 0) {
        unpaidInterest += interest
      }
      cursor = segmentEnd
    }
    lastAccrualDate = target
  }

  for (const ev of events) {
    if (ev.kind === 'end') {
      accrueTo(ev.date)
      break
    }
    const tx = ev.tx

    if (tx.type === 'emiConfigChange') {
      continue
    }

    accrueTo(tx.date)

    if (tx.type === 'balanceReconciliation') {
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
        createdAt: tx.createdAt,
      })
      continue
    }

    if (tx.type === 'interestAdjustment') {
      // Bank capitalizes interest onto principal (outstanding goes up)
      if (tx.amountPaise <= 0) continue
      unpaidInterest = 0
      lastAccrualDate = parseISODate(tx.date)
      principal += tx.amountPaise
      totalInterestPaid += tx.amountPaise
      ledger.push({
        date: tx.date,
        type: 'interestAdjustment',
        description: tx.notes ?? 'Bank interest capitalized',
        amountPaise: tx.amountPaise,
        interestPaise: tx.amountPaise,
        principalPaise: -tx.amountPaise,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        createdAt: tx.createdAt,
      })
      continue
    }

    if (tx.type === 'emi') {
      const paymentPaise = tx.status === 'missed' ? 0 : tx.amountPaise
      if (paymentPaise > 0) {
        const principalPaid = Math.min(paymentPaise, principal)
        principal = Math.max(0, principal - principalPaid)
        totalPrincipalPaid += principalPaid
        ledger.push({
          date: tx.date,
          type: 'emi',
          description: tx.notes ?? `EMI (${tx.status})`,
          amountPaise: paymentPaise,
          interestPaise: 0,
          principalPaise: principalPaid,
          closingPrincipalPaise: principal,
          transactionId: tx.id,
          createdAt: tx.createdAt,
        })
      } else if (tx.status === 'missed') {
        ledger.push({
          date: tx.date,
          type: 'emi',
          description: tx.notes ?? 'EMI (missed)',
          amountPaise: 0,
          interestPaise: 0,
          principalPaise: 0,
          closingPrincipalPaise: principal,
          transactionId: tx.id,
          createdAt: tx.createdAt,
        })
      }
      continue
    }

    if (tx.type === 'extra' && tx.amountPaise > 0) {
      const paymentPaise = tx.amountPaise
      const principalPaid = Math.min(paymentPaise, principal)
      principal = Math.max(0, principal - principalPaid)
      totalExtra += paymentPaise
      totalPrincipalPaid += principalPaid
      ledger.push({
        date: tx.date,
        type: 'extra',
        description: tx.notes ?? 'Extra payment',
        amountPaise: paymentPaise,
        interestPaise: 0,
        principalPaise: principalPaid,
        closingPrincipalPaise: principal,
        transactionId: tx.id,
        createdAt: tx.createdAt,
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
      totalPrincipalPaidPaise: totalPrincipalPaid,
      totalExtraPaymentsPaise: totalExtra,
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
    const interestAccrued = entriesInPeriod
      .filter((l) => l.type === 'interestAdjustment')
      .reduce((s, l) => s + l.interestPaise, 0)
    const emiRows = entriesInPeriod.filter((l) => l.type === 'emi')
    const extra = entriesInPeriod
      .filter((l) => l.type === 'extra')
      .reduce((s, l) => s + l.amountPaise, 0)
    const interestPaid = interestAccrued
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