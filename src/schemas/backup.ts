import { z } from 'zod'

export const loanConfigSchema = z.object({
  id: z.string(),
  originalPrincipalPaise: z.number().int().nonnegative(),
  seedOutstandingPaise: z.number().int().nonnegative(),
  seedOutstandingDate: z.string(),
  annualInterestRatePercent: z.string().refine((value) => {
    const rate = Number(value)
    return Number.isFinite(rate) && rate >= 0 && rate <= 100
  }),
  /** Zero allowed for a fresh / cleared setup before the user saves loan details */
  monthlyEmiPaise: z.number().int().nonnegative(),
  loanStartDate: z.string(),
  emiDayOfMonth: z.number().int().min(1).max(31),
  nextEmiDate: z.string(),
  interestMethod: z.literal('dailyReducing'),
  dayCountConvention: z.union([z.literal(365), z.literal(360)]),
  currency: z.literal('INR'),
  isSampleData: z.boolean(),
})

export const rateChangeSchema = z.object({
  id: z.string(),
  effectiveDate: z.string(),
  annualRatePercent: z.string(),
})

export const emiConfigChangeSchema = z.object({
  id: z.string(),
  effectiveDate: z.string(),
  monthlyEmiPaise: z.number().int().positive(),
})

const baseTx = z.object({
  id: z.string(),
  date: z.string(),
  createdAt: z.string().optional(),
  notes: z.string().optional(),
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
    amountPaise: z.number().int().positive(),
  }),
  baseTx.extend({
    type: z.literal('balanceReconciliation'),
    bankOutstandingPaise: z.number().int().nonnegative(),
  }),
  baseTx.extend({
    type: z.literal('emiConfigChange'),
    monthlyEmiPaise: z.number().int().positive(),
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

export type BackupSchema = z.infer<typeof backupSchema>