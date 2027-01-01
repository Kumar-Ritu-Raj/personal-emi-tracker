import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLoan } from '../../context/LoanContext'
import { useTheme } from '../../hooks/useTheme'
import { toISODate } from '../../services/interestCalculator'
import { generateId } from '../../services/storageService'
import { paiseToRupees, parseRupeeInput } from '../../utils/money'
import { Button } from '../common/Button'
import { Card, CardTitle } from '../common/Card'
import { CurrencyInput } from '../common/CurrencyInput'
import { DateInput } from '../common/DateInput'
import { Modal } from '../common/Modal'
import type {
  BackupPayload,
  BalanceReconciliationTransaction,
  LoanConfig,
  RateChange,
  Transaction,
} from '../../types/loan'

const SETTINGS_RECON_ID = 'settings-outstanding'

const loanSchema = z
  .object({
    originalPrincipal: z.string().min(1, 'Required'),
    leftPrincipal: z.string().min(1, 'Required'),
    annualRate: z
      .string()
      .min(1, 'Required')
      .refine((value) => {
        const rate = Number(value)
        return Number.isFinite(rate) && rate >= 0 && rate <= 100
      }, 'Use a rate from 0 to 100'),
    monthlyEmi: z.string().min(1, 'Required'),
    loanStartDate: z.string().min(1, 'Required'),
    emiDay: z
      .string()
      .min(1, 'Required')
      .refine((s) => {
        const n = Number(s)
        return Number.isFinite(n) && n >= 1 && n <= 31
      }, 'Day 1–31'),
    nextEmiDate: z.string().min(1, 'Required'),
    dayCount: z.union([z.literal('365'), z.literal('360')]),
  })
  .superRefine((data, ctx) => {
    if (data.nextEmiDate < data.loanStartDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'Next EMI date cannot be before loan start',
        path: ['nextEmiDate'],
      })
    }

    const nextDateDay = Number(data.nextEmiDate.slice(-2))
    if (
      Number.isFinite(nextDateDay) &&
      nextDateDay !== Number(data.emiDay)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Next EMI date must use the EMI day of month',
        path: ['nextEmiDate'],
      })
    }
  })

type LoanForm = z.infer<typeof loanSchema>

function syncRateHistoryWithAnnualRate(
  rateHistory: RateChange[],
  loanStartDate: string,
  annualRate: string,
): RateChange[] {
  const atStart = rateHistory.find((r) => r.effectiveDate === loanStartDate)
  if (atStart) {
    return rateHistory.map((r) =>
      r.effectiveDate === loanStartDate ? { ...r, annualRatePercent: annualRate } : r,
    )
  }
  if (rateHistory.length > 0) {
    return rateHistory.map((r, i) =>
      i === 0 ? { ...r, annualRatePercent: annualRate } : r,
    )
  }
  return [
    {
      id: generateId('rate'),
      effectiveDate: loanStartDate,
      annualRatePercent: annualRate,
    },
  ]
}

function configToFormValues(
  config: LoanConfig,
  outstandingPaise: number,
): LoanForm {
  const left =
    outstandingPaise > 0 ? outstandingPaise : config.seedOutstandingPaise
  return {
    originalPrincipal: paiseToRupees(config.originalPrincipalPaise).toString(),
    leftPrincipal:
      left > 0 ? paiseToRupees(left).toString() : '',
    annualRate: config.annualInterestRatePercent,
    monthlyEmi:
      config.monthlyEmiPaise > 0
        ? paiseToRupees(config.monthlyEmiPaise).toString()
        : '',
    loanStartDate: config.loanStartDate,
    emiDay: String(config.emiDayOfMonth),
    nextEmiDate: config.nextEmiDate,
    dayCount: String(config.dayCountConvention) as '365' | '360',
  }
}

function buildTransactionsWithOutstanding(
  existing: Transaction[],
  leftPaise: number,
  asOfDate: string,
): Transaction[] {
  const withoutSetupRecon = existing.filter(
    (t) => !(t.type === 'balanceReconciliation' && t.id === SETTINGS_RECON_ID),
  )
  const recon: BalanceReconciliationTransaction = {
    id: SETTINGS_RECON_ID,
    type: 'balanceReconciliation',
    date: asOfDate,
    bankOutstandingPaise: leftPaise,
    createdAt: new Date().toISOString(),
    notes: 'Principal left (from settings)',
  }
  return [...withoutSetupRecon, recon].sort((a, b) => a.date.localeCompare(b.date))
}

export function SettingsPage() {
  const {
    loanConfig,
    rateHistory,
    transactions,
    summary,
    saveLoanSetup,
    resetAllData,
    exportData,
    parseImport,
    importData,
  } = useLoan()
  const { mode, setTheme } = useTheme()
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [backupMessage, setBackupMessage] = useState<string | null>(null)
  const [backupError, setBackupError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LoanForm>({
    resolver: zodResolver(loanSchema),
  })

  useEffect(() => {
    if (!loanConfig) return
    const outstanding = summary?.outstandingPrincipalPaise ?? loanConfig.seedOutstandingPaise
    reset(configToFormValues(loanConfig, outstanding))
  }, [loanConfig, summary?.outstandingPrincipalPaise, reset])

  if (!loanConfig) return <p className="p-4 text-slate-500">Loading…</p>

  const onSaveLoan = handleSubmit(
    async (data) => {
      setSaveError(null)
      setSaveMessage(null)
      const monthlyEmiPaise = parseRupeeInput(data.monthlyEmi)
      const originalPrincipalPaise = parseRupeeInput(data.originalPrincipal)
      const leftPaise = parseRupeeInput(data.leftPrincipal)
      if (monthlyEmiPaise <= 0) {
        setSaveError('Monthly EMI must be greater than zero.')
        return
      }
      if (originalPrincipalPaise <= 0) {
        setSaveError('Original principal must be greater than zero.')
        return
      }
      if (leftPaise < 0 || leftPaise > originalPrincipalPaise) {
        setSaveError('Left principal must be between zero and original principal.')
        return
      }

      const today = toISODate(new Date())
      const nextConfig: LoanConfig = {
        ...loanConfig,
        originalPrincipalPaise,
        seedOutstandingPaise: leftPaise,
        seedOutstandingDate: today,
        annualInterestRatePercent: data.annualRate,
        monthlyEmiPaise,
        loanStartDate: data.loanStartDate,
        emiDayOfMonth: Number(data.emiDay),
        nextEmiDate: data.nextEmiDate,
        dayCountConvention: Number(data.dayCount) as 365 | 360,
        isSampleData: false,
      }

      const nextRates = syncRateHistoryWithAnnualRate(
        rateHistory,
        data.loanStartDate,
        data.annualRate,
      )

      const nextTransactions = buildTransactionsWithOutstanding(
        transactions,
        leftPaise,
        today,
      )

      try {
        await saveLoanSetup(nextConfig, nextRates, nextTransactions)
        setSaveMessage('Saved.')
      } catch {
        setSaveError('Could not save. Try again.')
      }
    },
    (invalid) => {
      const first = Object.values(invalid)[0]
      setSaveError(first?.message ?? 'Please check all fields.')
      setSaveMessage(null)
    },
  )

  const onReset = async () => {
    setResetError(null)
    try {
      await resetAllData()
      setResetOpen(false)
      setSaveMessage(null)
      setSaveError(null)
    } catch {
      setResetError('Could not clear data. Try again or reload the app.')
    }
  }

  const onExport = async () => {
    setBackupError(null)
    setBackupMessage(null)
    setExporting(true)
    try {
      const data = await exportData()
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `personal-emi-tracker-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      setBackupMessage('Backup downloaded.')
    } catch {
      setBackupError('Could not export data. Try again.')
    } finally {
      setExporting(false)
    }
  }

  const onImportFile = async (file: File) => {
    setBackupError(null)
    setBackupMessage(null)
    try {
      const raw = JSON.parse(await file.text()) as unknown
      setPendingImport(parseImport(raw))
    } catch {
      setBackupError('This file is not a valid Personal EMI Tracker backup.')
    }
  }

  const onConfirmImport = async () => {
    if (!pendingImport) return
    setBackupError(null)
    setBackupMessage(null)
    setImporting(true)
    try {
      await importData(pendingImport)
      setPendingImport(null)
      setBackupMessage('Backup imported successfully.')
    } catch {
      setBackupError('Could not import this backup. Your existing data was not changed.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle className="mb-3">Your loan</CardTitle>
        <form className="space-y-3" onSubmit={onSaveLoan} noValidate>
          <FormRow label="Original principal (₹)" error={errors.originalPrincipal?.message}>
            <CurrencyInput {...register('originalPrincipal')} />
          </FormRow>
          <FormRow
            label="Principal left / outstanding (₹)"
            error={errors.leftPrincipal?.message}
          >
            <CurrencyInput {...register('leftPrincipal')} />
          </FormRow>
          <FormRow label="Annual interest rate (%)" error={errors.annualRate?.message}>
            <input
              className="field"
              {...register('annualRate')}
            />
          </FormRow>
          <FormRow label="Monthly EMI (₹)" error={errors.monthlyEmi?.message}>
            <CurrencyInput {...register('monthlyEmi')} />
          </FormRow>
          <FormRow label="Loan start date" error={errors.loanStartDate?.message}>
            <DateInput {...register('loanStartDate')} />
          </FormRow>
          <FormRow label="EMI date (day of month)" error={errors.emiDay?.message}>
            <input type="number" min={1} max={31} className="field" {...register('emiDay')} />
          </FormRow>
          <FormRow label="Next EMI date" error={errors.nextEmiDate?.message}>
            <DateInput {...register('nextEmiDate')} />
          </FormRow>
          <FormRow label="Day count">
            <select className="field" {...register('dayCount')}>
              <option value="365">Actual / 365</option>
              <option value="360">30 / 360</option>
            </select>
          </FormRow>

          {saveError && <Banner tone="error">{saveError}</Banner>}
          {saveMessage && <Banner tone="success">{saveMessage}</Banner>}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Card>

      <Card>
        <CardTitle className="mb-2">Backup & restore</CardTitle>
        <p className="mb-3 text-sm text-slate-500">
          Export all loan data as a JSON file, or import a backup from another device.
          Importing replaces all current data.
        </p>
        {backupError && <Banner tone="error">{backupError}</Banner>}
        {backupMessage && <Banner tone="success">{backupMessage}</Banner>}
        <div className="mt-3 space-y-2">
          <Button className="w-full" onClick={() => void onExport()} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export all data'}
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => importInputRef.current?.click()}
            disabled={importing}
          >
            Import backup
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void onImportFile(file)
            }}
          />
        </div>
      </Card>

      <Card>
        <CardTitle className="mb-2">Reset</CardTitle>
        <p className="mb-3 text-sm text-slate-500">
          Clear all loan data and payment history. Then enter your details above and save.
        </p>
        <Button
          variant="danger"
          className="w-full"
          onClick={() => {
            setResetError(null)
            setResetOpen(true)
          }}
        >
          Clear all data
        </Button>
      </Card>

      <Card>
        <CardTitle className="mb-2">Theme</CardTitle>
        <select
          value={mode}
          onChange={(e) => setTheme(e.target.value as 'system' | 'light' | 'dark')}
          className="field"
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </Card>

      <Modal open={resetOpen} title="Clear all data?" onClose={() => setResetOpen(false)}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">
          This removes your loan setup and every payment record on this device. You cannot undo
          this.
        </p>
        {resetError && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
            {resetError}
          </p>
        )}
        <Button variant="danger" className="mb-2 w-full" onClick={() => void onReset()}>
          Yes, clear everything
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => setResetOpen(false)}>
          Cancel
        </Button>
      </Modal>

      <Modal
        open={pendingImport !== null}
        title="Import this backup?"
        onClose={() => {
          if (!importing) setPendingImport(null)
        }}
      >
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">
          This replaces your current loan setup, rate history, EMI history, and every payment
          record on this device. You cannot undo this.
        </p>
        <Button
          className="mb-2 w-full"
          onClick={() => void onConfirmImport()}
          disabled={importing}
        >
          {importing ? 'Importing…' : 'Yes, replace all data'}
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => setPendingImport(null)}
          disabled={importing}
        >
          Cancel
        </Button>
      </Modal>
    </div>
  )
}

function FormRow({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-600 dark:text-slate-400">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  )
}

function Banner({
  tone,
  children,
}: {
  tone: 'error' | 'success'
  children: React.ReactNode
}) {
  const cls =
    tone === 'error'
      ? 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200'
      : 'bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-200'
  return <p className={`rounded-lg px-3 py-2 text-sm ${cls}`}>{children}</p>
}