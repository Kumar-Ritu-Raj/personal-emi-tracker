import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type {
  BackupPayload,
  EmiConfigChange,
  LoanConfig,
  RateChange,
  Transaction,
} from '../types/loan'
import { buildLoanSummary } from '../services/loanSummary'
import { replayLoan } from '../services/loanReplay'
import { projectLoanClosure } from '../services/loanProjection'
import { mergeAmortizationSchedule } from '../services/amortizationCalculator'
import {
  deleteTransaction,
  exportBackup,
  generateId,
  clearAllLoanData,
  importBackup,
  initializeIfEmpty,
  saveTransactions,
  saveLoanConfig,
  saveRateHistory,
  upsertTransaction,
  validateBackupJson,
} from '../services/storageService'

interface LoanState {
  loading: boolean
  error: string | null
  loanConfig: LoanConfig | null
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
}

interface LoanContextValue extends LoanState {
  summary: ReturnType<typeof buildLoanSummary> | null
  replay: ReturnType<typeof replayLoan> | null
  projection: ReturnType<typeof projectLoanClosure> | null
  schedule: ReturnType<typeof mergeAmortizationSchedule>
  refresh: () => Promise<void>
  updateLoanConfig: (config: LoanConfig) => Promise<void>
  setRateHistory: (rates: RateChange[]) => Promise<void>
  addTransaction: (tx: Transaction) => Promise<void>
  updateTransaction: (tx: Transaction) => Promise<void>
  removeTransaction: (id: string) => Promise<void>
  exportData: () => Promise<BackupPayload>
  importData: (payload: BackupPayload) => Promise<void>
  parseImport: (raw: unknown) => BackupPayload
  resetAllData: () => Promise<void>
  saveLoanSetup: (
    config: LoanConfig,
    rates: RateChange[],
    transactions: Transaction[],
  ) => Promise<void>
}

const LoanContext = createContext<LoanContextValue | null>(null)

export function LoanProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoanState>({
    loading: true,
    error: null,
    loanConfig: null,
    rateHistory: [],
    emiConfigHistory: [],
    transactions: [],
  })

  const hydrate = useCallback(async () => {
    try {
      const data = await initializeIfEmpty()
      setState({
        loading: false,
        error: null,
        loanConfig: data.loanConfig,
        rateHistory: data.rateHistory,
        emiConfigHistory: data.emiConfigHistory,
        transactions: data.transactions,
      })
    } catch (e) {
      setState((s) => ({
        ...s,
        loading: false,
        error: e instanceof Error ? e.message : 'Failed to load data',
      }))
    }
  }, [])

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const { loanConfig, rateHistory, emiConfigHistory, transactions } = state

  const replay = useMemo(() => {
    if (!loanConfig) return null
    return replayLoan({
      config: loanConfig,
      rateHistory,
      emiConfigHistory,
      transactions,
    })
  }, [loanConfig, rateHistory, emiConfigHistory, transactions])

  const projection = useMemo(() => {
    if (!loanConfig || !replay) return null
    return projectLoanClosure(
      loanConfig,
      rateHistory,
      emiConfigHistory,
      replay,
    )
  }, [loanConfig, rateHistory, emiConfigHistory, replay])

  const schedule = useMemo(() => {
    if (!replay || !projection) return []
    return mergeAmortizationSchedule(replay, projection)
  }, [replay, projection])

  const summary = useMemo(() => {
    if (!loanConfig) return null
    return buildLoanSummary(
      loanConfig,
      rateHistory,
      emiConfigHistory,
      transactions,
    )
  }, [loanConfig, rateHistory, emiConfigHistory, transactions])

  const updateLoanConfig = useCallback(async (config: LoanConfig) => {
    setState((s) => ({ ...s, loanConfig: config }))
    await saveLoanConfig(config)
  }, [])

  const setRateHistory = useCallback(async (rates: RateChange[]) => {
    setState((s) => ({ ...s, rateHistory: rates }))
    await saveRateHistory(rates)
  }, [])

  const addTransaction = useCallback(
    async (tx: Transaction) => {
      const id = tx.id || generateId('tx')
      const withId = {
        ...tx,
        id,
        createdAt: tx.createdAt ?? new Date().toISOString(),
      }
      setState((s) => ({
        ...s,
        transactions: [...s.transactions, withId].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      }))
      await upsertTransaction(withId)
    },
    [],
  )

  const updateTransaction = useCallback(
    async (tx: Transaction) => {
      const withCreatedAt = {
        ...tx,
        createdAt: tx.createdAt ?? new Date().toISOString(),
      }
      setState((s) => ({
        ...s,
        transactions: s.transactions
          .map((t) => (t.id === tx.id ? withCreatedAt : t))
          .sort((a, b) => a.date.localeCompare(b.date)),
      }))
      await upsertTransaction(withCreatedAt)
    },
    [],
  )

  const removeTransaction = useCallback(async (id: string) => {
    setState((s) => ({
      ...s,
      transactions: s.transactions.filter((t) => t.id !== id),
    }))
    await deleteTransaction(id)
  }, [])

  const exportData = useCallback(() => exportBackup(), [])

  const importData = useCallback(async (payload: BackupPayload) => {
    await importBackup(payload)
    await hydrate()
  }, [hydrate])

  const parseImport = useCallback((raw: unknown) => validateBackupJson(raw), [])

  const resetAllData = useCallback(async () => {
    const empty = await clearAllLoanData()
    setState({
      loading: false,
      error: null,
      loanConfig: empty.loanConfig,
      rateHistory: empty.rateHistory,
      emiConfigHistory: empty.emiConfigHistory,
      transactions: empty.transactions,
    })
  }, [])

  const saveLoanSetup = useCallback(
    async (config: LoanConfig, rates: RateChange[], txs: Transaction[]) => {
      setState((s) => ({
        ...s,
        loanConfig: config,
        rateHistory: rates,
        transactions: txs,
      }))
      await saveLoanConfig(config)
      await saveRateHistory(rates)
      await saveTransactions(txs)
    },
    [],
  )

  const value: LoanContextValue = {
    ...state,
    summary,
    replay,
    projection,
    schedule,
    refresh: hydrate,
    updateLoanConfig,
    setRateHistory,
    addTransaction,
    updateTransaction,
    removeTransaction,
    exportData,
    importData,
    parseImport,
    resetAllData,
    saveLoanSetup,
  }

  return <LoanContext.Provider value={value}>{children}</LoanContext.Provider>
}

export function useLoan() {
  const ctx = useContext(LoanContext)
  if (!ctx) throw new Error('useLoan must be used within LoanProvider')
  return ctx
}