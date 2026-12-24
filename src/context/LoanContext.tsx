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
  LoanSummary,
  MultiLoanBackupPayload,
  RateChange,
  Transaction,
} from '../types/loan'
import { buildLoanSummary } from '../services/loanSummary'
import { replayLoan } from '../services/loanReplay'
import { projectLoanClosure } from '../services/loanProjection'
import { mergeAmortizationSchedule } from '../services/amortizationCalculator'
import {
  buildCombinedLoanSummary,
  type CombinedLoanSummary,
} from '../services/loanAggregate'
import {
  exportBackup,
  generateId,
  clearAllLoanData,
  importBackup,
  initializeIfEmpty,
  saveTransactionsForLoan,
  saveLoanConfig,
  saveRateHistoryForLoan,
  upsertTransaction,
  createTransaction,
  validateBackupJson,
  deleteLoan as deleteLoanFromStorage,
} from '../services/storageService'
import { toISODate } from '../services/interestCalculator'

interface LoanState {
  loading: boolean
  error: string | null
  loans: LoanConfig[]
  selectedLoanId: string | null
  allRateHistory: RateChange[]
  allEmiConfigHistory: EmiConfigChange[]
  allTransactions: Transaction[]
}

interface LoanContextValue extends LoanState {
  loanConfig: LoanConfig | null
  rateHistory: RateChange[]
  emiConfigHistory: EmiConfigChange[]
  transactions: Transaction[]
  summary: LoanSummary | null
  replay: ReturnType<typeof replayLoan> | null
  projection: ReturnType<typeof projectLoanClosure> | null
  schedule: ReturnType<typeof mergeAmortizationSchedule>
  allSummaries: Array<{ loan: LoanConfig; summary: LoanSummary }>
  combinedSummary: CombinedLoanSummary
  refresh: () => Promise<void>
  selectLoan: (id: string) => void
  updateLoanConfig: (config: LoanConfig) => Promise<void>
  createLoan: (config: LoanConfig) => Promise<void>
  archiveLoan: (id: string) => Promise<void>
  deleteLoan: (id: string) => Promise<void>
  setRateHistory: (rates: RateChange[]) => Promise<void>
  addTransaction: (tx: Transaction) => Promise<void>
  updateTransaction: (tx: Transaction) => Promise<void>
  removeTransaction: (id: string) => Promise<void>
  exportData: () => Promise<MultiLoanBackupPayload>
  importData: (payload: BackupPayload | MultiLoanBackupPayload) => Promise<void>
  parseImport: (raw: unknown) => BackupPayload | MultiLoanBackupPayload
  resetAllData: () => Promise<void>
  saveLoanSetup: (
    config: LoanConfig,
    rates: RateChange[],
    transactions: Transaction[],
  ) => Promise<void>
}

const LoanContext = createContext<LoanContextValue | null>(null)

function selectedIdFromStorage(): string | null {
  try {
    return localStorage.getItem('selectedLoanId')
  } catch {
    return null
  }
}

function persistSelectedId(id: string): void {
  try {
    localStorage.setItem('selectedLoanId', id)
  } catch {
    // localStorage can be unavailable in privacy modes.
  }
}

export function LoanProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoanState>({
    loading: true,
    error: null,
    loans: [],
    selectedLoanId: null,
    allRateHistory: [],
    allEmiConfigHistory: [],
    allTransactions: [],
  })

  const hydrate = useCallback(async () => {
    try {
      const data = await initializeIfEmpty()
      setState(() => {
        const storedId = selectedIdFromStorage()
        const selectedLoanId =
          data.loans.find((loan) => loan.id === storedId)?.id ??
          data.loans.find((loan) => loan.loanStatus !== 'archived')?.id ??
          data.loans[0]?.id ??
          null
        if (selectedLoanId) persistSelectedId(selectedLoanId)
        return {
          loading: false,
          error: null,
          loans: data.loans,
          selectedLoanId,
          allRateHistory: data.rateHistory,
          allEmiConfigHistory: data.emiConfigHistory,
          allTransactions: data.transactions,
        }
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

  const {
    loans,
    selectedLoanId,
    allRateHistory,
    allEmiConfigHistory,
    allTransactions,
  } = state

  const loanConfig = useMemo(
    () => loans.find((loan) => loan.id === selectedLoanId) ?? null,
    [loans, selectedLoanId],
  )
  const rateHistory = useMemo(
    () => allRateHistory.filter((rate) => rate.loanId === selectedLoanId),
    [allRateHistory, selectedLoanId],
  )
  const emiConfigHistory = useMemo(
    () =>
      allEmiConfigHistory.filter((item) => item.loanId === selectedLoanId),
    [allEmiConfigHistory, selectedLoanId],
  )
  const transactions = useMemo(
    () =>
      allTransactions.filter((transaction) => transaction.loanId === selectedLoanId),
    [allTransactions, selectedLoanId],
  )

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

  const allSummaries = useMemo(
    () =>
      loans.map((loan) => {
        const rates = allRateHistory.filter((rate) => rate.loanId === loan.id)
        const emiHistory = allEmiConfigHistory.filter(
          (item) => item.loanId === loan.id,
        )
        const txs = allTransactions.filter(
          (transaction) => transaction.loanId === loan.id,
        )
        return {
          loan,
          summary: buildLoanSummary(loan, rates, emiHistory, txs),
        }
      }),
    [loans, allRateHistory, allEmiConfigHistory, allTransactions],
  )

  const combinedSummary = useMemo<CombinedLoanSummary>(() => {
    return buildCombinedLoanSummary(allSummaries)
  }, [allSummaries])

  const selectLoan = useCallback((id: string) => {
    setState((s) => ({ ...s, selectedLoanId: id }))
    persistSelectedId(id)
  }, [])

  const updateLoanConfig = useCallback(async (config: LoanConfig) => {
    const now = new Date().toISOString()
    const withTimestamp = { ...config, updatedAt: now }
    setState((s) => ({
      ...s,
      loans: s.loans.map((loan) =>
        loan.id === config.id ? withTimestamp : loan,
      ),
    }))
    await saveLoanConfig(withTimestamp)
  }, [])

  const createLoan = useCallback(async (config: LoanConfig) => {
    const now = new Date().toISOString()
    const withTimestamp = {
      ...config,
      loanStatus: config.loanStatus ?? ('active' as const),
      createdAt: config.createdAt ?? now,
      updatedAt: now,
    }
    setState((s) => ({
      ...s,
      loans: [...s.loans, withTimestamp],
      selectedLoanId: withTimestamp.id,
    }))
    persistSelectedId(withTimestamp.id)
    await saveLoanConfig(withTimestamp)
  }, [])

  const archiveLoan = useCallback(async (id: string) => {
    const loan = state.loans.find((item) => item.id === id)
    if (!loan) return
    await updateLoanConfig({ ...loan, loanStatus: 'archived' })
  }, [state.loans, updateLoanConfig])

  const deleteLoan = useCallback(async (id: string) => {
    await deleteLoanFromStorage(id)
    setState((s) => {
      const loans = s.loans.filter((loan) => loan.id !== id)
      const selectedLoanId =
        s.selectedLoanId === id ? (loans[0]?.id ?? null) : s.selectedLoanId
      if (selectedLoanId) persistSelectedId(selectedLoanId)
      return {
        ...s,
        loans,
        selectedLoanId,
        allRateHistory: s.allRateHistory.filter((rate) => rate.loanId !== id),
        allEmiConfigHistory: s.allEmiConfigHistory.filter(
          (item) => item.loanId !== id,
        ),
        allTransactions: s.allTransactions.filter(
          (transaction) => transaction.loanId !== id,
        ),
      }
    })
  }, [])

  const setRateHistory = useCallback(
    async (rates: RateChange[]) => {
      if (!selectedLoanId) throw new Error('No loan selected')
      setState((s) => ({
        ...s,
        allRateHistory: [
          ...s.allRateHistory.filter((rate) => rate.loanId !== selectedLoanId),
          ...rates.map((rate) => ({ ...rate, loanId: selectedLoanId })),
        ],
      }))
      await saveRateHistoryForLoan(selectedLoanId, rates)
    },
    [selectedLoanId],
  )

  const addTransaction = useCallback(
    async (tx: Transaction) => {
      if (!selectedLoanId) throw new Error('No loan selected')
      const id = tx.id || generateId('tx')
      const now = new Date().toISOString()
      const withId = {
        ...tx,
        id,
        loanId: selectedLoanId,
        createdAt: now,
        updatedAt: now,
      }
      setState((s) => ({
        ...s,
        allTransactions: [...s.allTransactions, withId].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      }))
      await createTransaction(withId)
    },
    [selectedLoanId],
  )

  const updateTransaction = useCallback(
    async (tx: Transaction) => {
      if (!selectedLoanId) throw new Error('No loan selected')
      const withTimestamp = {
        ...tx,
        loanId: selectedLoanId,
        updatedAt: new Date().toISOString(),
      }
      setState((s) => ({
        ...s,
        allTransactions: s.allTransactions
          .map((item) => (item.id === tx.id ? withTimestamp : item))
          .sort((a, b) => a.date.localeCompare(b.date)),
      }))
      await upsertTransaction(withTimestamp)
    },
    [selectedLoanId],
  )

  const removeTransaction = useCallback(
    async (id: string) => {
      if (!selectedLoanId) throw new Error('No loan selected')
      const reversal: Transaction = {
        id: generateId('reversal'),
        type: 'transactionReversal',
        date: toISODate(new Date()),
        reversesTransactionId: id,
        loanId: selectedLoanId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      setState((s) => ({
        ...s,
        allTransactions: [...s.allTransactions, reversal].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      }))
      await createTransaction(reversal)
    },
    [selectedLoanId],
  )

  const exportData = useCallback(() => exportBackup(), [])

  const importData = useCallback(
    async (payload: BackupPayload | MultiLoanBackupPayload) => {
      await importBackup(payload)
      await hydrate()
    },
    [hydrate],
  )

  const parseImport = useCallback(
    (raw: unknown) => validateBackupJson(raw),
    [],
  )

  const resetAllData = useCallback(async () => {
    const empty = await clearAllLoanData()
    setState({
      loading: false,
      error: null,
      loans: empty.loans,
      selectedLoanId: empty.loans[0]?.id ?? null,
      allRateHistory: empty.rateHistory,
      allEmiConfigHistory: empty.emiConfigHistory,
      allTransactions: empty.transactions,
    })
  }, [])

  const saveLoanSetup = useCallback(
    async (
      config: LoanConfig,
      rates: RateChange[],
      txs: Transaction[],
    ) => {
      const loanId = config.id
      setState((s) => ({
        ...s,
        selectedLoanId: loanId,
        loans: s.loans.some((loan) => loan.id === loanId)
          ? s.loans.map((loan) => (loan.id === loanId ? config : loan))
          : [...s.loans, config],
        allRateHistory: [
          ...s.allRateHistory.filter((rate) => rate.loanId !== loanId),
          ...rates.map((rate) => ({ ...rate, loanId })),
        ],
        allTransactions: [
          ...s.allTransactions.filter(
            (transaction) => transaction.loanId !== loanId,
          ),
          ...txs.map((transaction) => ({ ...transaction, loanId })),
        ],
      }))
      persistSelectedId(loanId)
      await saveLoanConfig(config)
      await saveRateHistoryForLoan(loanId, rates)
      await saveTransactionsForLoan(loanId, txs)
    },
    [],
  )

  const value: LoanContextValue = {
    ...state,
    loanConfig,
    rateHistory,
    emiConfigHistory,
    transactions,
    summary,
    replay,
    projection,
    schedule,
    allSummaries,
    combinedSummary,
    refresh: hydrate,
    selectLoan,
    updateLoanConfig,
    createLoan,
    archiveLoan,
    deleteLoan,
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
