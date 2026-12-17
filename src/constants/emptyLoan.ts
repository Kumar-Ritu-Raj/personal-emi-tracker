import type { BackupPayload } from '../types/loan'
import { toISODate } from '../services/interestCalculator'

export function createEmptyLoanBackup(): BackupPayload {
  const today = toISODate(new Date())
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    loanConfig: {
      id: 'loan-1',
      originalPrincipalPaise: 0,
      seedOutstandingPaise: 0,
      seedOutstandingDate: today,
      annualInterestRatePercent: '0',
      monthlyEmiPaise: 0,
      loanStartDate: today,
      emiDayOfMonth: 1,
      nextEmiDate: today,
      interestMethod: 'dailyReducing',
      dayCountConvention: 365,
      currency: 'INR',
      isSampleData: false,
    },
    rateHistory: [],
    emiConfigHistory: [],
    transactions: [],
  }
}