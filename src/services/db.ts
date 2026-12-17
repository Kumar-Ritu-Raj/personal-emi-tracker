import Dexie, { type Table } from 'dexie'
import type {
  EmiConfigChange,
  LoanConfig,
  RateChange,
  Transaction,
} from '../types/loan'

export interface MetaRow {
  key: string
  value: string
}

export class LoanDatabase extends Dexie {
  loanConfig!: Table<LoanConfig, string>
  rateHistory!: Table<RateChange, string>
  emiConfigHistory!: Table<EmiConfigChange, string>
  transactions!: Table<Transaction, string>
  meta!: Table<MetaRow, string>

  constructor() {
    super('LoanRepaymentTracker')
    this.version(1).stores({
      loanConfig: 'id',
      rateHistory: 'id, effectiveDate',
      transactions: 'id, date, type',
      emiConfigHistory: 'id, effectiveDate',
      meta: 'key',
    })
  }
}

export const db = new LoanDatabase()