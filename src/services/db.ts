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
  loans!: Table<LoanConfig, string>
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

    this.version(2)
      .stores({
        loans: 'id',
        loanConfig: 'id',
        rateHistory: 'id, effectiveDate, loanId',
        transactions: 'id, date, type, loanId',
        emiConfigHistory: 'id, effectiveDate, loanId',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        const legacyConfig = await tx.table('loanConfig').toCollection().first()
        if (!legacyConfig) return

        await tx.table('loans').put(legacyConfig)
        const loanId = legacyConfig.id
        const rates = await tx.table('rateHistory').toArray()
        await tx.table('rateHistory').bulkPut(
          rates.map((rate) => ({ ...rate, loanId })),
        )
        const emiHistory = await tx.table('emiConfigHistory').toArray()
        await tx.table('emiConfigHistory').bulkPut(
          emiHistory.map((item) => ({ ...item, loanId })),
        )
        const transactions = await tx.table('transactions').toArray()
        await tx.table('transactions').bulkPut(
          transactions.map((transaction) => ({ ...transaction, loanId })),
        )
      })
  }
}

export const db = new LoanDatabase()