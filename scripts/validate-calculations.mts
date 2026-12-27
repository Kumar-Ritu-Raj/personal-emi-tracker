/**
 * Manual sanity checks — run: npx tsx scripts/validate-calculations.mts
 */
import { tenureMonthsForEmi, calculateEmiPaise } from '../src/services/emiCalculator.ts'
import {
  monthlyInterestMonthlyRestPaise,
  toISODate,
} from '../src/services/interestCalculator.ts'
import { replayLoan } from '../src/services/loanReplay.ts'
import { projectLoanClosure } from '../src/services/loanProjection.ts'
import { buildLoanSummary } from '../src/services/loanSummary.ts'
import { interestSavedForExtraPayment } from '../src/services/repaymentSimulator.ts'
import type { LoanConfig, Transaction } from '../src/types/loan.ts'

const rupees = (p: number) => (p / 100).toFixed(2)

function baseConfig(overrides: Partial<LoanConfig> = {}): LoanConfig {
  return {
    id: '1',
    originalPrincipalPaise: 350000000,
    seedOutstandingPaise: 322873600,
    seedOutstandingDate: '2026-12-17',
    annualInterestRatePercent: '8',
    monthlyEmiPaise: 2650000,
    loanStartDate: '2010-01-01',
    emiDayOfMonth: 1,
    nextEmiDate: '2027-01-01',
    interestMethod: 'dailyReducing',
    dayCountConvention: 365,
    currency: 'INR',
    isSampleData: false,
    ...overrides,
  }
}

const recon = (p: number, date = '2026-12-17'): Transaction => ({
  id: 'settings-outstanding',
  type: 'balanceReconciliation',
  date,
  bankOutstandingPaise: p,
})

let failed = 0
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error('FAIL:', msg)
    failed++
  } else {
    console.log('OK:', msg)
  }
}

// --- Tenure formula ---
const P = 322873600
const months = tenureMonthsForEmi(P, '8', 2650000)
assert(months !== null && months >= 250 && months <= 255, `remaining months ~252 (got ${months})`)

const monthlyInt = monthlyInterestMonthlyRestPaise(P, '8')
assert(
  monthlyInt >= 2150000 && monthlyInt <= 2160000,
  `monthly interest P×8/12 ≈ ₹21,525 (got ₹${rupees(monthlyInt)})`,
)

// --- Capitalize + EMI replay ---
const config = baseConfig()
const noPaymentReplay = replayLoan({
  config,
  rateHistory: [
    {
      id: 'rate-change',
      effectiveDate: '2026-01-01',
      annualRatePercent: '9',
    },
  ],
  emiConfigHistory: [],
  transactions: [],
  asOfDate: '2027-02-01',
})
assert(
  noPaymentReplay.summary.outstandingPrincipalPaise === config.originalPrincipalPaise,
  'automatic interest accrual does not change principal',
)

let txs: Transaction[] = [recon(P)]
let r = replayLoan({ config, rateHistory: [], emiConfigHistory: [], transactions: txs })
assert(r.summary.outstandingPrincipalPaise === P, 'recon sets outstanding')

const asOfAfterPayments = '2027-02-01'
const bankInt: Transaction = {
  id: 'i1',
  type: 'interestAdjustment',
  date: '2027-01-01',
  amountPaise: monthlyInt,
  replaceAccrual: true,
}
txs = [...txs, bankInt]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: txs,
  asOfDate: asOfAfterPayments,
})
assert(
  r.summary.outstandingPrincipalPaise === P + monthlyInt,
  'bank interest increases principal',
)

const emi: Transaction = {
  id: 'e1',
  type: 'emi',
  date: '2027-01-01',
  amountPaise: 2650000,
  status: 'paid',
}
txs = [...txs, emi]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: txs,
  asOfDate: asOfAfterPayments,
})
const expectedAfterEmi = P + monthlyInt - 2650000
assert(
  r.summary.outstandingPrincipalPaise === expectedAfterEmi,
  `EMI reduces principal (got ${r.summary.outstandingPrincipalPaise}, want ${expectedAfterEmi})`,
)

const extra: Transaction = {
  id: 'x1',
  type: 'extra',
  date: '2027-01-15',
  amountPaise: 1000000,
}
txs = [...txs, extra]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: txs,
  asOfDate: asOfAfterPayments,
})
assert(
  r.summary.outstandingPrincipalPaise === expectedAfterEmi - 1000000,
  'extra reduces principal by full entered amount',
)
assert(r.summary.totalExtraPaymentsPaise === 1000000, 'extra total tracked')

const saved = interestSavedForExtraPayment(config, [], [], txs, 'x1')
assert(saved != null && saved > 0, 'interest saved on ₹10k prepay is positive')

const todayExtra: Transaction = {
  id: 'today-extra',
  type: 'extra',
  date: toISODate(new Date()),
  amountPaise: 1000000,
}
const todaySummary = buildLoanSummary(config, [], [], [recon(P), todayExtra])
assert(
  todaySummary.outstandingPrincipalPaise === P - 1000000,
  'today one-time payment changes summary principal',
)

// --- Projection aligns with tenure ---
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: [recon(P)],
  asOfDate: '2026-12-17',
})
const proj = projectLoanClosure(config, [], [], r, '2026-12-17')
assert(!proj.insufficientEmi, 'projection not insufficient at 8% / 26500')
assert(
  Math.abs(proj.remainingInstallments - (months ?? 0)) <= 2,
  `projection installments ~= formula (${proj.remainingInstallments} vs ${months})`,
)

const summary = buildLoanSummary(config, [], [], [recon(P)])
assert(
  summary.remainingMonths === months,
  'summary remaining months matches formula',
)
assert(
  summary.monthlyInterestPaise === monthlyInt,
  'dashboard monthly interest matches P×rate÷12',
)

// --- Total interest card uses projection ---
assert(
  summary.estimatedFutureInterestPaise === proj.totalFutureInterestPaise,
  'total interest (future) matches projection',
)

console.log('\n--- Sample outputs ---')
console.log('Outstanding ₹', rupees(P))
console.log('Remaining EMIs', months)
console.log('Monthly interest ₹', rupees(monthlyInt))
console.log('Future total interest ₹', rupees(proj.totalFutureInterestPaise))
console.log('Interest saved on ₹10k extra ₹', saved ? rupees(saved) : 'n/a')

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nAll checks passed.')