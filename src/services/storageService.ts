import type {
  BackupPayload,
  EmiConfigChange,
  LoanConfig,
  MultiLoanBackupPayload,
  RateChange,
  Transaction,
} from '../types/loan'
import { backupSchema, multiLoanBackupSchema } from '../schemas/backup'
import { createEmptyLoanBackup } from '../constants/emptyLoan'
import { db } from './db'

function assertUniqueTransactionIds(transactions: Transaction[]): void {
  const ids = new Set<string>()
  for (const tx of transactions) {
    if (ids.has(tx.id)) {
      throw new Error(`Duplicate transaction ID: ${tx.id}`)
    }
    ids.add(tx.id)
  }
}

function assertLoanIds(
  loanIds: Set<string>,
  rates: RateChange[],
  emiHistory: EmiConfigChange[],
  transactions: Transaction[],
): void {
  for (const rate of rates) {
    if (!rate.loanId || !loanIds.has(rate.loanId)) {
      throw new Error(`Rate history ${rate.id} has no valid loan ID`)
    }
  }
  for (const item of emiHistory) {
    if (!item.loanId || !loanIds.has(item.loanId)) {
      throw new Error(`EMI history ${item.id} has no valid loan ID`)
    }
  }
  for (const tx of transactions) {
    if (!tx.loanId || !loanIds.has(tx.loanId)) {
      throw new Error(`Transaction ${tx.id} has no valid loan ID`)
    }
  }
}

export async function loadAllAppData(): Promise<MultiLoanBackupPayload> {
  const [loans, rateHistory, emiConfigHistory, transactions] = await Promise.all([
    db.loans.toArray(),
    db.rateHistory.orderBy('effectiveDate').toArray(),
    db.emiConfigHistory.orderBy('effectiveDate').toArray(),
    db.transactions.orderBy('date').toArray(),
  ])
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    loans,
    rateHistory,
    emiConfigHistory,
    transactions,
  }
}

export async function loadAppData(): Promise<BackupPayload | null> {
  const data = await loadAllAppData()
  const config = data.loans[0]
  if (!config) return null
  return {
    version: 1,
    exportedAt: data.exportedAt,
    loanConfig: config,
    rateHistory: data.rateHistory.filter((r) => r.loanId === config.id),
    emiConfigHistory: data.emiConfigHistory.filter((e) => e.loanId === config.id),
    transactions: data.transactions.filter((t) => t.loanId === config.id),
  }
}

export async function initializeIfEmpty(): Promise<MultiLoanBackupPayload> {
  const existing = await loadAllAppData()
  if (existing.loans.length > 0) return existing
  const empty = createEmptyLoanBackup()
  await importBackup(empty, true)
  return loadAllAppData()
}

export async function clearAllLoanData(): Promise<MultiLoanBackupPayload> {
  const empty = createEmptyLoanBackup()
  await importBackup(empty, true)
  return loadAllAppData()
}

export async function importBackup(
  data: BackupPayload | MultiLoanBackupPayload,
  skipConfirm = false,
): Promise<void> {
  if ('loans' in data) {
    await importMultiLoanBackup(data, skipConfirm)
    return
  }
  const parsed = backupSchema.parse(data)
  assertUniqueTransactionIds(parsed.transactions)
  if (!skipConfirm) {
    // caller shows confirmation UI
  }
  const loanId = parsed.loanConfig.id
  await db.loanConfig.clear()
  await db.transaction(
    'rw',
    db.loans,
    db.rateHistory,
    db.emiConfigHistory,
    db.transactions,
    db.meta,
    async () => {
      await db.loans.clear()
      await db.rateHistory.clear()
      await db.emiConfigHistory.clear()
      await db.transactions.clear()
      await db.loans.put(parsed.loanConfig)
      await db.rateHistory.bulkPut(
        parsed.rateHistory.map((rate) => ({ ...rate, loanId })),
      )
      await db.emiConfigHistory.bulkPut(
        parsed.emiConfigHistory.map((item) => ({ ...item, loanId })),
      )
      await db.transactions.bulkPut(
        parsed.transactions.map((transaction) => ({ ...transaction, loanId })),
      )
      await db.meta.put({ key: 'schemaVersion', value: '2' })
    },
  )
}

async function importMultiLoanBackup(
  data: MultiLoanBackupPayload,
  skipConfirm = false,
): Promise<void> {
  const parsed = multiLoanBackupSchema.parse(data)
  assertUniqueTransactionIds(parsed.transactions)
  const loanIds = new Set(parsed.loans.map((loan) => loan.id))
  assertLoanIds(
    loanIds,
    parsed.rateHistory,
    parsed.emiConfigHistory,
    parsed.transactions,
  )
  if (!skipConfirm) {
    // caller shows confirmation UI
  }
  await db.loanConfig.clear()
  await db.transaction(
    'rw',
    db.loans,
    db.rateHistory,
    db.emiConfigHistory,
    db.transactions,
    db.meta,
    async () => {
      await db.loans.clear()
      await db.rateHistory.clear()
      await db.emiConfigHistory.clear()
      await db.transactions.clear()
      await db.loans.bulkPut(parsed.loans)
      await db.rateHistory.bulkPut(parsed.rateHistory)
      await db.emiConfigHistory.bulkPut(parsed.emiConfigHistory)
      await db.transactions.bulkPut(parsed.transactions)
      await db.meta.put({ key: 'schemaVersion', value: String(parsed.version) })
    },
  )
}

export async function exportBackup(): Promise<MultiLoanBackupPayload> {
  return loadAllAppData()
}

export function validateBackupJson(
  raw: unknown,
): BackupPayload | MultiLoanBackupPayload {
  if (typeof raw === 'object' && raw !== null && 'loans' in raw) {
    const parsed = multiLoanBackupSchema.parse(raw)
    assertUniqueTransactionIds(parsed.transactions)
    const loanIds = new Set(parsed.loans.map((loan) => loan.id))
    assertLoanIds(
      loanIds,
      parsed.rateHistory,
      parsed.emiConfigHistory,
      parsed.transactions,
    )
    return parsed
  }
  const parsed = backupSchema.parse(raw)
  assertUniqueTransactionIds(parsed.transactions)
  return parsed
}

export async function saveLoanConfig(config: LoanConfig): Promise<void> {
  await db.loans.put(config)
}

export async function saveRateHistoryForLoan(
  loanId: string,
  rates: RateChange[],
): Promise<void> {
  await db.transaction('rw', db.rateHistory, async () => {
    await db.rateHistory.where('loanId').equals(loanId).delete()
    await db.rateHistory.bulkPut(rates.map((rate) => ({ ...rate, loanId })))
  })
}

export async function saveEmiConfigHistoryForLoan(
  loanId: string,
  items: EmiConfigChange[],
): Promise<void> {
  await db.transaction('rw', db.emiConfigHistory, async () => {
    await db.emiConfigHistory.where('loanId').equals(loanId).delete()
    await db.emiConfigHistory.bulkPut(items.map((item) => ({ ...item, loanId })))
  })
}

export async function saveTransactionsForLoan(
  loanId: string,
  transactions: Transaction[],
): Promise<void> {
  await db.transaction('rw', db.transactions, async () => {
    await db.transactions.where('loanId').equals(loanId).delete()
    await db.transactions.bulkPut(
      transactions.map((transaction) => ({ ...transaction, loanId })),
    )
  })
}

export async function upsertTransaction(tx: Transaction): Promise<void> {
  if (!tx.loanId) throw new Error('Transaction has no loan ID')
  await db.transactions.put(tx)
}

export async function createTransaction(tx: Transaction): Promise<void> {
  if (!tx.loanId) throw new Error('Transaction has no loan ID')
  await db.transaction('rw', db.transactions, async () => {
    const existing = await db.transactions.get(tx.id)
    if (existing) {
      throw new Error(`Transaction ${tx.id} already exists`)
    }
    await db.transactions.add(tx)
  })
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.delete(id)
}

export async function deleteLoan(loanId: string): Promise<void> {
  await db.transaction(
    'rw',
    db.loans,
    db.rateHistory,
    db.emiConfigHistory,
    db.transactions,
    async () => {
      await db.loans.delete(loanId)
      await db.rateHistory.where('loanId').equals(loanId).delete()
      await db.emiConfigHistory.where('loanId').equals(loanId).delete()
      await db.transactions.where('loanId').equals(loanId).delete()
    },
  )
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}
