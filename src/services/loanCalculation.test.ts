import { describe, expect, it } from 'vitest'
import type {
  LoanConfig,
  Transaction,
} from '../types/loan'
import { buildLoanSummary } from './loanSummary'
import { replayLoan } from './loanReplay'
import { projectLoanClosure } from './loanProjection'
import { validateBackupJson } from './storageService'
import { buildCombinedLoanSummary } from './loanAggregate'
import { buildEmiCalendar } from './emiCalendar'

function config(overrides: Partial<LoanConfig> = {}): LoanConfig {
  return {
    id: 'loan',
    originalPrincipalPaise: 100000,
    seedOutstandingPaise: 100000,
    seedOutstandingDate: '2026-01-01',
    annualInterestRatePercent: '12',
    monthlyEmiPaise: 1000,
    loanStartDate: '2026-01-01',
    emiDayOfMonth: 1,
    nextEmiDate: '2026-02-01',
    interestMethod: 'dailyReducing',
    dayCountConvention: 365,
    currency: 'INR',
    isSampleData: false,
    ...overrides,
  }
}

function replay(
  transactions: Transaction[],
  overrides: Partial<LoanConfig> = {},
  asOfDate = '2026-01-31',
) {
  return replayLoan({
    config: config(overrides),
    rateHistory: [],
    emiConfigHistory: [],
    transactions,
    asOfDate,
  })
}

describe('ledger calculation', () => {
  it('calculates daily reducing interest', () => {
    const result = replay([], {}, '2026-01-02')
    expect(result.summary.unpaidInterestPaise).toBe(33)
  })

  it('calculates monthly-rest interest without mixing methods', () => {
    const result = replay([], { interestMethod: 'monthlyRest' }, '2026-02-01')
    expect(result.summary.unpaidInterestPaise).toBe(1000)
  })

  it('allocates EMI to interest before principal', () => {
    const result = replay(
      [{ id: 'emi', type: 'emi', date: '2026-01-31', amountPaise: 1000, status: 'paid' }],
      {},
    )
    expect(result.summary.unpaidInterestPaise).toBe(0)
    expect(result.summary.totalInterestPaidPaise).toBe(990)
    expect(result.summary.totalPrincipalPaidPaise).toBe(10)
    expect(result.summary.outstandingPrincipalPaise).toBe(99990)
  })

  it('applies a one-time payment only to principal', () => {
    const result = replay([
      { id: 'extra', type: 'extra', date: '2026-01-31', amountPaise: 10000 },
    ])
    expect(result.summary.outstandingPrincipalPaise).toBe(90000)
    expect(result.summary.totalInterestPaidPaise).toBe(0)
    expect(result.summary.unpaidInterestPaise).toBe(990)
  })

  it('records charged interest independently from capitalization', () => {
    const result = replay([
      {
        id: 'charged',
        type: 'interestCharged',
        date: '2026-01-31',
        amountPaise: 500,
      },
    ])
    expect(result.summary.outstandingPrincipalPaise).toBe(100000)
    expect(result.summary.unpaidInterestPaise).toBe(1490)
    expect(result.summary.totalInterestChargedPaise).toBe(500)
  })

  it('capitalizes actual bank interest onto principal', () => {
    const result = replay([
      {
        id: 'capitalized',
        type: 'interestCapitalized',
        date: '2026-01-31',
        amountPaise: 990,
        replaceAccrual: true,
      },
    ])
    expect(result.summary.outstandingPrincipalPaise).toBe(100990)
    expect(result.summary.unpaidInterestPaise).toBe(0)
    expect(result.summary.totalInterestPaidPaise).toBe(0)
  })

  it('applies a rate change only from its effective date', () => {
    const result = replay(
      [
        {
          id: 'rate',
          type: 'rateChange',
          date: '2026-01-31',
          annualRatePercent: '24',
        },
      ],
      {},
      '2026-02-01',
    )
    expect(result.currentRatePercent).toBe('24')
    expect(result.summary.unpaidInterestPaise).toBe(1056)
  })

  it('adds additional loan disbursement to principal', () => {
    const result = replay([
      {
        id: 'disbursement',
        type: 'loanDisbursement',
        date: '2026-01-31',
        amountPaise: 50000,
      },
    ])
    expect(result.summary.outstandingPrincipalPaise).toBe(150000)
    expect(result.summary.totalDisbursedPaise).toBe(150000)
  })

  it('orders multiple transactions on the same date', () => {
    const result = replay(
      [
        { id: 'emi', type: 'emi', date: '2026-01-31', amountPaise: 1000, status: 'paid' },
        {
          id: 'charged',
          type: 'interestCharged',
          date: '2026-01-31',
          amountPaise: 500,
        },
      ],
      { annualInterestRatePercent: '0' },
    )
    expect(result.summary.totalInterestPaidPaise).toBe(500)
    expect(result.summary.totalPrincipalPaidPaise).toBe(500)
    expect(result.summary.outstandingPrincipalPaise).toBe(99500)
  })

  it('keeps unpaid interest when EMI is insufficient', () => {
    const result = replay(
      [{ id: 'emi', type: 'emi', date: '2026-01-31', amountPaise: 500, status: 'paid' }],
      {},
    )
    expect(result.summary.totalInterestPaidPaise).toBe(500)
    expect(result.summary.outstandingPrincipalPaise).toBe(100000)
    expect(result.summary.unpaidInterestPaise).toBe(490)
  })

  it('supports a final smaller EMI and early closure', () => {
    const result = replay(
      [{ id: 'emi', type: 'emi', date: '2026-01-31', amountPaise: 1500, status: 'paid' }],
      {
        annualInterestRatePercent: '0',
        originalPrincipalPaise: 1000,
        seedOutstandingPaise: 1000,
      },
    )
    expect(result.summary.outstandingPrincipalPaise).toBe(0)

    const projection = projectLoanClosure(
      config({
        annualInterestRatePercent: '0',
        monthlyEmiPaise: 100000,
        nextEmiDate: '2026-02-01',
      }),
      [],
      [],
      replay([], { annualInterestRatePercent: '0' }, '2026-01-01'),
      '2026-01-01',
    )
    expect(projection.closureDate).toBe('2026-02-01')
  })

  it('recalculates after editing and reversing historical transactions', () => {
    const extra: Transaction = {
      id: 'extra',
      type: 'extra',
      date: '2026-01-31',
      amountPaise: 10000,
    }
    const edited = { ...extra, amountPaise: 20000 }
    expect(replay([edited]).summary.outstandingPrincipalPaise).toBe(80000)

    const reversed = replay([
      extra,
      {
        id: 'reversal',
        type: 'transactionReversal',
        date: '2026-02-01',
        reversesTransactionId: extra.id,
      },
    ])
    expect(reversed.summary.outstandingPrincipalPaise).toBe(100000)
  })

  it('reconciles to a bank-confirmed outstanding principal', () => {
    const result = replay([
      {
        id: 'reconcile',
        type: 'balanceReconciliation',
        date: '2026-01-31',
        bankOutstandingPaise: 90000,
      },
    ])
    expect(result.summary.outstandingPrincipalPaise).toBe(90000)
  })

  it('calculates dashboard percentages from disbursed principal', () => {
    const today = new Date().toISOString().slice(0, 10)
    const loan = config({
      loanStartDate: today,
      seedOutstandingDate: today,
      nextEmiDate: today,
    })
    const summary = buildLoanSummary(
      loan,
      [],
      [],
      [{ id: 'extra', type: 'extra', date: today, amountPaise: 10000 }],
    )
    expect(summary.principalRepaidPercent).toBe(10)
    expect(summary.principalRemainingPercent).toBe(90)
  })

  it('keeps multiple loans independent and combines dashboard totals', () => {
    const today = new Date().toISOString().slice(0, 10)
    const loanA = config({
      id: 'loan-a',
      loanName: 'Loan A',
      loanStartDate: today,
      seedOutstandingDate: today,
      nextEmiDate: today,
      annualInterestRatePercent: '12',
      monthlyEmiPaise: 1000,
    })
    const loanB = config({
      id: 'loan-b',
      loanName: 'Loan B',
      originalPrincipalPaise: 200000,
      seedOutstandingPaise: 200000,
      loanStartDate: today,
      seedOutstandingDate: today,
      nextEmiDate: today,
      annualInterestRatePercent: '24',
      monthlyEmiPaise: 2000,
    })
    const summaryA = buildLoanSummary(
      loanA,
      [],
      [],
      [{ id: 'extra-a', loanId: 'loan-a', type: 'extra', date: today, amountPaise: 10000 }],
    )
    const summaryB = buildLoanSummary(
      loanB,
      [],
      [],
      [{ id: 'extra-b', loanId: 'loan-b', type: 'extra', date: today, amountPaise: 20000 }],
    )
    const combined = buildCombinedLoanSummary([
      { loan: loanA, summary: summaryA },
      { loan: loanB, summary: summaryB },
    ])
    expect(combined.totalOutstandingPrincipalPaise).toBe(270000)
    expect(combined.totalOriginalPrincipalPaise).toBe(300000)
    expect(combined.totalMonthlyEmiPaise).toBe(3000)
    expect(combined.totalPrincipalRepaidPaise).toBe(30000)
    expect(combined.activeLoanCount).toBe(2)
    expect(summaryA.currentAnnualRatePercent).toBe('12')
    expect(summaryB.currentAnnualRatePercent).toBe('24')
  })

  it('builds one combined EMI calendar row per loan', () => {
    const today = new Date().toISOString().slice(0, 10)
    const loan = config({
      id: 'loan-calendar',
      loanStartDate: today,
      seedOutstandingDate: today,
      nextEmiDate: today,
    })
    const summary = buildLoanSummary(loan, [], [], [])
    const rows = buildEmiCalendar(
      [{ loan, summary }],
      [
        {
          id: 'emi-calendar',
          loanId: loan.id,
          type: 'emi',
          date: today,
          amountPaise: 1000,
          status: 'paid',
        },
      ],
      today,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.status).toBe('Paid')
  })

  it('rejects duplicate transaction IDs in backups', () => {
    const tx = {
      id: 'duplicate',
      type: 'extra',
      date: '2026-01-31',
      amountPaise: 10000,
    } as const
    expect(() =>
      validateBackupJson({
        version: 1,
        exportedAt: '2026-01-31',
        loanConfig: config(),
        rateHistory: [],
        emiConfigHistory: [],
        transactions: [tx, tx],
      }),
    ).toThrow('Duplicate transaction ID')
  })
})
