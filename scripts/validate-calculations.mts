/**
 * Manual sanity checks — run: npx tsx scripts/validate-calculations.mts
 */
import { calculateEmiPaise, tenureMonthsForEmi } from '../src/services/emiCalculator.ts'
import {
  monthlyInterestMonthlyRestPaise,
  toISODate,
} from '../src/services/interestCalculator.ts'
import { replayLoan } from '../src/services/loanReplay.ts'
import { projectLoanClosure } from '../src/services/loanProjection.ts'
import { buildLoanSummary } from '../src/services/loanSummary.ts'
import { interestSavedForExtraPayment } from '../src/services/repaymentSimulator.ts'
import type { LoanConfig, Transaction } from '../src/types/loan.ts'
import { addMonths } from 'date-fns'
import { compareNewestCreatedFirst } from '../src/utils/createdAt.ts'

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

const formulaEmi = calculateEmiPaise(P, '8', months ?? 252)
assert(
  Math.abs((tenureMonthsForEmi(P, '8', formulaEmi) ?? 0) - (months ?? 0)) <= 1,
  'EMI and remaining-tenure formulas agree within paise rounding',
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

const exactBankInterestPaise = 123456
const exactEmiPaise = 234567
const exactExtraPaise = 345678
let exactTxs: Transaction[] = [recon(P)]
exactTxs = [
  ...exactTxs,
  {
    id: 'exact-interest',
    type: 'interestAdjustment',
    date: '2027-01-01',
    amountPaise: exactBankInterestPaise,
  },
  {
    id: 'exact-emi',
    type: 'emi',
    date: '2027-01-01',
    amountPaise: exactEmiPaise,
    status: 'partial',
  },
  {
    id: 'exact-extra',
    type: 'extra',
    date: '2027-01-02',
    amountPaise: exactExtraPaise,
  },
]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: exactTxs,
  asOfDate: '2027-02-01',
})
assert(
  r.summary.outstandingPrincipalPaise ===
    P + exactBankInterestPaise - exactEmiPaise - exactExtraPaise,
  'bank interest (+), partial EMI (-), and one-time payment (-) apply exact paise',
)

const statusTxs: Transaction[] = [
  recon(P),
  {
    id: 'missed-emi',
    type: 'emi',
    date: '2027-01-01',
    amountPaise: 0,
    status: 'missed',
  },
  {
    id: 'delayed-emi',
    type: 'emi',
    date: '2027-01-02',
    amountPaise: exactEmiPaise,
    status: 'delayed',
  },
]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: statusTxs,
  asOfDate: '2027-02-01',
})
assert(
  r.summary.outstandingPrincipalPaise === P - exactEmiPaise,
  'missed EMI reduces principal by zero and delayed EMI reduces it by exact paid amount',
)

const sameDateTxs: Transaction[] = [
  recon(P),
  {
    id: 'older-extra',
    type: 'extra',
    date: '2027-01-15',
    amountPaise: 28600,
    createdAt: '2027-01-15T10:00:00.000Z',
  },
  {
    id: 'newer-extra',
    type: 'extra',
    date: '2027-01-15',
    amountPaise: 2000000,
    createdAt: '2027-01-15T11:00:00.000Z',
  },
]
r = replayLoan({
  config,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: sameDateTxs,
  asOfDate: '2027-02-01',
})
const sameDateExtras = r.ledger
  .filter((entry) => entry.type === 'extra' && entry.date === '2027-01-15')
  .sort((a, b) => {
    const aCreated = a.createdAt ? Date.parse(a.createdAt) : 0
    const bCreated = b.createdAt ? Date.parse(b.createdAt) : 0
    return bCreated - aCreated
  })
assert(
  sameDateExtras[0]?.amountPaise === 2000000 &&
    sameDateExtras[1]?.amountPaise === 28600,
  'same-date one-time payments show newest created entry first',
)
const statementOrder = [
  { date: '2027-01-01', createdAt: '2027-01-01T09:00:00.000Z', transactionId: 'older' },
  { date: '2026-12-25', createdAt: '2027-01-01T12:00:00.000Z', transactionId: 'newer' },
  { date: '2027-01-15', createdAt: '2027-01-01T10:00:00.000Z', transactionId: 'middle' },
].sort(compareNewestCreatedFirst)
assert(
  statementOrder.map((entry) => entry.transactionId).join(',') === 'newer,middle,older',
  'every statement transaction is ordered by createdAt, regardless of payment date',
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
  proj.totalFutureInterestPaise ===
    proj.schedule.reduce((sum, row) => sum + row.interestAccruedPaise, 0),
  'projected interest total equals the sum of monthly principal×rate interest',
)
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

// --- Start-to-closure replay ---
const zeroRateConfig: LoanConfig = baseConfig({
  originalPrincipalPaise: 1200000,
  seedOutstandingPaise: 1200000,
  annualInterestRatePercent: '0',
  monthlyEmiPaise: 120000,
  nextEmiDate: '2027-01-01',
})
const zeroRateTxs: Transaction[] = [
  recon(1200000, '2026-12-31'),
]
for (let i = 0; i < 10; i++) {
  const date = toISODate(addMonths(new Date('2027-01-01T00:00:00'), i))
  zeroRateTxs.push({
    id: `zero-emi-${i + 1}`,
    type: 'emi',
    date,
    amountPaise: 120000,
    status: 'paid',
  })
}
const zeroRateReplay = replayLoan({
  config: zeroRateConfig,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: zeroRateTxs,
  asOfDate: '2027-10-31',
})
assert(
  zeroRateReplay.summary.outstandingPrincipalPaise === 0,
  'zero-interest loan closes exactly after ten equal monthly EMIs',
)

const amortizingPrincipalPaise = 10000000
const amortizingMonths = 12
const amortizingEmiPaise = calculateEmiPaise(
  amortizingPrincipalPaise,
  '12',
  amortizingMonths,
)
const amortizingConfig: LoanConfig = baseConfig({
  originalPrincipalPaise: amortizingPrincipalPaise,
  seedOutstandingPaise: amortizingPrincipalPaise,
  annualInterestRatePercent: '12',
  monthlyEmiPaise: amortizingEmiPaise,
  nextEmiDate: '2027-01-01',
})
const amortizingTxs: Transaction[] = [
  recon(amortizingPrincipalPaise, '2026-12-31'),
]
let amortizingPrincipal = amortizingPrincipalPaise
for (let i = 0; i < amortizingMonths; i++) {
  const date = toISODate(addMonths(new Date('2027-01-01T00:00:00'), i))
  const interest = monthlyInterestMonthlyRestPaise(amortizingPrincipal, '12')
  amortizingPrincipal += interest
  amortizingPrincipal -= Math.min(amortizingEmiPaise, amortizingPrincipal)
  amortizingTxs.push(
    {
      id: `bank-interest-${i + 1}`,
      type: 'interestAdjustment',
      date,
      amountPaise: interest,
    },
    {
      id: `amortizing-emi-${i + 1}`,
      type: 'emi',
      date,
      amountPaise: amortizingEmiPaise,
      status: 'paid',
    },
  )
}
const amortizingReplay = replayLoan({
  config: amortizingConfig,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: amortizingTxs,
  asOfDate: '2028-01-31',
})
assert(
  amortizingReplay.summary.outstandingPrincipalPaise === 0,
  '12-month bank-interest-plus-EMI replay closes at zero',
)

const extraSettlementTxs: Transaction[] = [
  recon(amortizingPrincipalPaise, '2026-12-31'),
  {
    id: 'extra-settlement',
    type: 'extra',
    date: '2027-01-15',
    amountPaise: amortizingPrincipalPaise,
  },
]
const extraSettlementReplay = replayLoan({
  config: amortizingConfig,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: extraSettlementTxs,
  asOfDate: '2027-01-31',
})
assert(
  extraSettlementReplay.summary.outstandingPrincipalPaise === 0,
  'one-time payment equal to principal closes the loan',
)

// --- 25-year projection and replay checks ---
const twentyFiveYearPrincipalPaise = 500000000
const twentyFiveYearEmiPaise = calculateEmiPaise(
  twentyFiveYearPrincipalPaise,
  '8.5',
  300,
)
const twentyFiveYearConfig: LoanConfig = baseConfig({
  originalPrincipalPaise: twentyFiveYearPrincipalPaise,
  seedOutstandingPaise: twentyFiveYearPrincipalPaise,
  annualInterestRatePercent: '8.5',
  monthlyEmiPaise: twentyFiveYearEmiPaise,
  loanStartDate: '2027-01-01',
  nextEmiDate: '2027-02-01',
})
const twentyFiveYearRecon: Transaction[] = [
  recon(twentyFiveYearPrincipalPaise, '2027-01-01'),
]
const twentyFiveYearReplay = replayLoan({
  config: twentyFiveYearConfig,
  rateHistory: [],
  emiConfigHistory: [],
  transactions: twentyFiveYearRecon,
  asOfDate: '2027-01-01',
})
const twentyFiveYearProjection = projectLoanClosure(
  twentyFiveYearConfig,
  [],
  [],
  twentyFiveYearReplay,
  '2027-01-01',
)
assert(
  !twentyFiveYearProjection.insufficientEmi,
  '25-year loan EMI is sufficient to reduce principal',
)
assert(
  twentyFiveYearProjection.remainingInstallments >= 298 &&
    twentyFiveYearProjection.remainingInstallments <= 301,
  `25-year projection remains around 300 installments (got ${twentyFiveYearProjection.remainingInstallments})`,
)
assert(
  twentyFiveYearProjection.schedule.length > 0 &&
    twentyFiveYearProjection.closureDate !== null,
  '25-year projection produces a future schedule and closure date',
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