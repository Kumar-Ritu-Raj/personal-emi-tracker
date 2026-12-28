import type { BackupPayload } from '../types/loan'
import { rupeesToPaise } from '../utils/money'

/** Clearly labeled sample loan — edit in Settings */
export function createSampleBackup(): BackupPayload {
  const loanStart = '2026-03-01'
  const seedDate = '2026-12-01'
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    loanConfig: {
      id: 'loan-1',
      originalPrincipalPaise: rupeesToPaise(3500000),
      seedOutstandingPaise: rupeesToPaise(2743234),
      seedOutstandingDate: seedDate,
      annualInterestRatePercent: '7.25',
      monthlyEmiPaise: rupeesToPaise(26500),
      loanStartDate: loanStart,
      emiDayOfMonth: 5,
      nextEmiDate: '2026-12-05',
      interestMethod: 'dailyReducing',
      dayCountConvention: 365,
      currency: 'INR',
      isSampleData: true,
    },
    rateHistory: [
      {
        id: 'rate-1',
        effectiveDate: loanStart,
        annualRatePercent: '7.25',
      },
      {
        id: 'rate-2',
        effectiveDate: '2026-10-01',
        annualRatePercent: '7.45',
      },
      {
        id: 'rate-3',
        effectiveDate: '2026-11-01',
        annualRatePercent: '7.5',
      },
      {
        id: 'rate-4',
        effectiveDate: '2026-12-01',
        annualRatePercent: '8',
      },
    ],
    emiConfigHistory: [],
    transactions: [
      {
        id: 'recon-1',
        type: 'balanceReconciliation',
        date: seedDate,
        bankOutstandingPaise: rupeesToPaise(2743234),
        notes: 'Sample: align with bank outstanding',
      },
    ],
  }
}