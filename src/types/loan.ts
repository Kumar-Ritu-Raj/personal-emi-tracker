export type DayCountConvention = 365 | 360
export type InterestMethod = 'dailyReducing' | 'monthlyRest'
export type CurrencyCode = 'INR'
export type LoanCategory =
  | 'Home Loan'
  | 'Personal Loan'
  | 'Car Loan'
  | 'Education Loan'
  | 'Business Loan'
  | 'Gold Loan'
  | 'Credit Card EMI'
  | 'Other'
export type LoanStatus = 'active' | 'closed' | 'archived'

export type TransactionType =
  | 'emi'
  | 'extra'
  | 'interestAdjustment'
  | 'balanceReconciliation'
  | 'emiConfigChange'
  | 'interestCharged'
  | 'interestCapitalized'
  | 'rateChange'
  | 'loanDisbursement'
  | 'transactionReversal'

export type EmiPaymentStatus = 'paid' | 'partial' | 'missed' | 'delayed'

export interface LoanConfig {
  id: string
  originalPrincipalPaise: number
  /** Bank-reported outstanding used only for initial sync hints */
  seedOutstandingPaise: number
  seedOutstandingDate: string
  annualInterestRatePercent: string
  monthlyEmiPaise: number
  loanStartDate: string
  emiDayOfMonth: number
  nextEmiDate: string
  interestMethod: InterestMethod
  dayCountConvention: DayCountConvention
  currency: CurrencyCode
  isSampleData: boolean
  loanName?: string
  bankName?: string
  loanCategory?: LoanCategory
  loanStatus?: LoanStatus
  createdAt?: string
  updatedAt?: string
}

export interface InterestChargedTransaction extends TransactionBase {
  type: 'interestCharged'
  amountPaise: number
  interestPeriodStart?: string
  interestPeriodEnd?: string
  capitalized?: boolean
  replaceAccrual?: boolean
}

export interface InterestCapitalizedTransaction extends TransactionBase {
  type: 'interestCapitalized'
  amountPaise: number
  interestPeriodStart?: string
  interestPeriodEnd?: string
  replaceAccrual?: boolean
}

export interface RateChangeTransaction extends TransactionBase {
  type: 'rateChange'
  annualRatePercent: string
}

export interface LoanDisbursementTransaction extends TransactionBase {
  type: 'loanDisbursement'
  amountPaise: number
}

export interface TransactionReversal extends TransactionBase {
  type: 'transactionReversal'
  reversesTransactionId: string
}

export interface RateChange {
  id: string
  effectiveDate: string
  annualRatePercent: string
  loanId?: string
}

export interface EmiConfigChange {
  id: string
  effectiveDate: string
  monthlyEmiPaise: number
  loanId?: string
}

export interface TransactionBase {
  id: string
  date: string
  notes?: string
  applicableAnnualRatePercent?: string
  openingPrincipalPaise?: number
  interestAccruedPaise?: number
  interestPaidPaise?: number
  principalReductionPaise?: number
  closingPrincipalPaise?: number
  bankReferenceNumber?: string
  createdAt?: string
  updatedAt?: string
  loanId?: string
}

export interface EmiTransaction extends TransactionBase {
  type: 'emi'
  amountPaise: number
  status: EmiPaymentStatus
  scheduledDueDate?: string
}

export interface ExtraPaymentTransaction extends TransactionBase {
  type: 'extra'
  amountPaise: number
}

export interface InterestAdjustmentTransaction extends TransactionBase {
  type: 'interestAdjustment'
  amountPaise: number
  /** When true, replaces engine accrual for the period rather than adding */
  replaceAccrual?: boolean
}

export interface BalanceReconciliationTransaction extends TransactionBase {
  type: 'balanceReconciliation'
  bankOutstandingPaise: number
}

export interface EmiConfigChangeTransaction extends TransactionBase {
  type: 'emiConfigChange'
  monthlyEmiPaise: number
}

export type Transaction =
  | EmiTransaction
  | ExtraPaymentTransaction
  | InterestAdjustmentTransaction
  | BalanceReconciliationTransaction
  | EmiConfigChangeTransaction
  | InterestChargedTransaction
  | InterestCapitalizedTransaction
  | RateChangeTransaction
  | LoanDisbursementTransaction
  | TransactionReversal

export interface LedgerEntry {
  date: string
  type: TransactionType | 'accrual' | 'opening'
  description: string
  amountPaise: number
  interestPaise: number
  principalPaise: number
  closingPrincipalPaise: number
  transactionId?: string
  applicableAnnualRatePercent?: string
  openingPrincipalPaise?: number
  interestAccruedPaise?: number
  interestPaidPaise?: number
  principalReductionPaise?: number
  replacedAccrualPaise?: number
}

export interface PeriodBreakdown {
  installmentNumber: number
  dueDate: string
  periodStart: string
  periodEnd: string
  openingPrincipalPaise: number
  interestAccruedPaise: number
  emiAmountPaise: number
  interestPaidPaise: number
  principalPaidPaise: number
  extraPaymentPaise: number
  closingPrincipalPaise: number
  isProjected: boolean
  annualRatePercent: string
}

export interface LoanSummary {
  asOfDate: string
  originalPrincipalPaise: number
  outstandingPrincipalPaise: number
  principalRepaidPaise: number
  principalRepaidPercent: number
  principalRemainingPercent: number
  principalReductionFromNextEmiPaise: number
  totalInterestPaidPaise: number
  totalInterestChargedPaise: number
  totalExtraPaymentsPaise: number
  totalDisbursedPaise: number
  currentAnnualRatePercent: string
  monthlyEmiPaise: number
  monthlyInterestPaise: number
  unpaidInterestPaise: number
  bankOutstandingPaise: number | null
  calculatedVsBankDiffPaise: number | null
  insufficientEmi: boolean
  closureDate: string | null
  remainingMonths: number | null
  /** Calendar days from asOfDate until closureDate */
  remainingDays: number | null
  remainingInstallments: number | null
  estimatedFutureInterestPaise: number | null
  estimatedFutureRepaymentPaise: number | null
  totalPrepaymentInterestSavedPaise: number
  monthsSaved: number
}

export interface ProjectionResult {
  closureDate: string | null
  remainingInstallments: number
  totalFutureInterestPaise: number
  totalFutureRepaymentPaise: number
  insufficientEmi: boolean
  schedule: PeriodBreakdown[]
}

export interface BackupPayload {
  version: number
  exportedAt: string
  loanConfig: LoanConfig
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
}

export interface MultiLoanBackupPayload {
  version: number
  exportedAt: string
  loans: LoanConfig[]
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
}