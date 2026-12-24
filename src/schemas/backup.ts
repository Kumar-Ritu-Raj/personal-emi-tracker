import { z } from 'zod'

export const loanConfigSchema = z.object({
  id: z.string(),
  originalPrincipalPaise: z.number().int().nonnegative(),
  seedOutstandingPaise: z.number().int().nonnegative(),
  seedOutstandingDate: z.string(),
  annualInterestRatePercent: z.string(),
  /** Zero allowed for a fresh / cleared setup before the user saves loan details */
  monthlyEmiPaise: z.number().int().nonnegative(),
  loanStartDate: z.string(),
  emiDayOfMonth: z.number().int().min(1).max(31),
  nextEmiDate: z.string(),
  interestMethod: z.enum(['dailyReducing', 'monthlyRest']),
  dayCountConvention: z.union([z.literal(365), z.literal(360)]),
  currency: z.literal('INR'),
  isSampleData: z.boolean(),
  loanName: z.string().optional(),
  bankName: z.string().optional(),
  loanCategory: z
    .enum([
      'Home Loan',
      'Personal Loan',
      'Car Loan',
      'Education Loan',
      'Business Loan',
      'Gold Loan',
      'Credit Card EMI',
      'Other',
    ])
    .optional(),
  loanStatus: z.enum(['active', 'closed', 'archived']).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
})

export const rateChangeSchema = z.object({
  id: z.string(),
  effectiveDate: z.string(),
  annualRatePercent: z.string(),
  loanId: z.string().optional(),
})

export const emiConfigChangeSchema = z.object({
  id: z.string(),
  effectiveDate: z.string(),
  monthlyEmiPaise: z.number().int().positive(),
  loanId: z.string().optional(),
})

const baseTx = z.object({
  id: z.string(),
  date: z.string(),
  notes: z.string().optional(),
  applicableAnnualRatePercent: z.string().optional(),
  openingPrincipalPaise: z.number().int().nonnegative().optional(),
  interestAccruedPaise: z.number().int().nonnegative().optional(),
  interestPaidPaise: z.number().int().nonnegative().optional(),
  principalReductionPaise: z.number().int().nonnegative().optional(),
  closingPrincipalPaise: z.number().int().nonnegative().optional(),
  bankReferenceNumber: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  loanId: z.string().optional(),
})

export const transactionSchema = z.discriminatedUnion('type', [
  baseTx.extend({
    type: z.literal('emi'),
    amountPaise: z.number().int().nonnegative(),
    status: z.enum(['paid', 'partial', 'missed', 'delayed']),
    scheduledDueDate: z.string().optional(),
  }),
  baseTx.extend({
    type: z.literal('extra'),
    amountPaise: z.number().int().positive(),
  }),
  baseTx.extend({
    type: z.literal('interestAdjustment'),
    amountPaise: z.number().int(),
    replaceAccrual: z.boolean().optional(),
  }),
  baseTx.extend({
    type: z.literal('balanceReconciliation'),
    bankOutstandingPaise: z.number().int().nonnegative(),
  }),
  baseTx.extend({
    type: z.literal('emiConfigChange'),
    monthlyEmiPaise: z.number().int().positive(),
  }),
  baseTx.extend({
    type: z.literal('interestCharged'),
    amountPaise: z.number().int().nonnegative(),
    interestPeriodStart: z.string().optional(),
    interestPeriodEnd: z.string().optional(),
    capitalized: z.boolean().optional(),
    replaceAccrual: z.boolean().optional(),
  }),
  baseTx.extend({
    type: z.literal('interestCapitalized'),
    amountPaise: z.number().int().nonnegative(),
    interestPeriodStart: z.string().optional(),
    interestPeriodEnd: z.string().optional(),
    replaceAccrual: z.boolean().optional(),
  }),
  baseTx.extend({
    type: z.literal('rateChange'),
    annualRatePercent: z.string(),
  }),
  baseTx.extend({
    type: z.literal('loanDisbursement'),
    amountPaise: z.number().int().positive(),
  }),
  baseTx.extend({
    type: z.literal('transactionReversal'),
    reversesTransactionId: z.string(),
  }),
])

export const backupSchema = z.object({
  version: z.number().int(),
  exportedAt: z.string(),
  loanConfig: loanConfigSchema,
  rateHistory: z.array(rateChangeSchema),
  emiConfigHistory: z.array(emiConfigChangeSchema),
  transactions: z.array(transactionSchema),
})

export const multiLoanBackupSchema = z.object({
  version: z.number().int(),
  exportedAt: z.string(),
  loans: z.array(loanConfigSchema),
  rateHistory: z.array(rateChangeSchema),
  emiConfigHistory: z.array(emiConfigChangeSchema),
  transactions: z.array(transactionSchema),
})

export type BackupSchema = z.infer<typeof backupSchema>