import type { BackupPayload, EmiConfigChange, LoanConfig, RateChange, Transaction } from '../types/loan'
import { backupSchema } from '../schemas/backup'
import { createEmptyLoanBackup } from '../constants/emptyLoan'
import { db } from './db'

export async function loadAppData(): Promise<BackupPayload | null> {
  const config = await db.loanConfig.toCollection().first()
  if (!config) return null
  const rateHistory = await db.rateHistory.orderBy('effectiveDate').toArray()
  const emiConfigHistory = await db.emiConfigHistory.orderBy('effectiveDate').toArray()
  const transactions = await db.transactions.orderBy('date').toArray()
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    loanConfig: config,
    rateHistory,
    emiConfigHistory,
    transactions,
  }
}

export async function initializeIfEmpty(): Promise<BackupPayload> {
  const existing = await loadAppData()
  if (existing) return existing
  const empty = createEmptyLoanBackup()
  await importBackup(empty, true)
  return empty
}

export async function clearAllLoanData(): Promise<BackupPayload> {
  const empty = createEmptyLoanBackup()
  await importBackup(empty, true)
  return empty
}

export async function importBackup(data: BackupPayload, skipConfirm = false): Promise<void> {
  const parsed = backupSchema.parse(data)
  if (!skipConfirm) {
    // caller shows confirmation UI
  }
  await db.transaction(
    'rw',
    db.loanConfig,
    db.rateHistory,
    db.emiConfigHistory,
    db.transactions,
    db.meta,
    async () => {
      await db.loanConfig.clear()
      await db.rateHistory.clear()
      await db.emiConfigHistory.clear()
      await db.transactions.clear()
      await db.loanConfig.put(parsed.loanConfig)
      await db.rateHistory.bulkPut(parsed.rateHistory)
      await db.emiConfigHistory.bulkPut(parsed.emiConfigHistory)
      await db.transactions.bulkPut(parsed.transactions)
      await db.meta.put({ key: 'schemaVersion', value: String(parsed.version) })
    },
  )
}

export async function exportBackup(): Promise<BackupPayload> {
  const data = await loadAppData()
  if (!data) throw new Error('No loan data to export')
  return {
    ...data,
    exportedAt: new Date().toISOString(),
  }
}

export function validateBackupJson(raw: unknown): BackupPayload {
  return backupSchema.parse(raw)
}

export async function saveLoanConfig(config: LoanConfig): Promise<void> {
  await db.loanConfig.put(config)
}

export async function saveRateHistory(rates: RateChange[]): Promise<void> {
  await db.transaction('rw', db.rateHistory, async () => {
    await db.rateHistory.clear()
    await db.rateHistory.bulkPut(rates)
  })
}

export async function saveEmiConfigHistory(items: EmiConfigChange[]): Promise<void> {
  await db.transaction('rw', db.emiConfigHistory, async () => {
    await db.emiConfigHistory.clear()
    await db.emiConfigHistory.bulkPut(items)
  })
}

export async function saveTransactions(transactions: Transaction[]): Promise<void> {
  await db.transaction('rw', db.transactions, async () => {
    await db.transactions.clear()
    await db.transactions.bulkPut(transactions)
  })
}

export async function upsertTransaction(tx: Transaction): Promise<void> {
  await db.transactions.put(tx)
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.delete(id)
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}