import { useEffect, useState } from 'react'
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
  BalanceReconciliationTransaction,
  LoanCategory,
  LoanConfig,
  LoanStatus,
  RateChange,
  Transaction,
} from '../../types/loan'

const SETTINGS_RECON_ID = 'settings-outstanding'

const loanSchema = z.object({
  loanName: z.string().optional(),
  bankName: z.string().optional(),
  loanCategory: z.enum([
    'Home Loan',
    'Personal Loan',
    'Car Loan',
    'Education Loan',
    'Business Loan',
    'Gold Loan',
    'Credit Card EMI',
    'Other',
  ]),
  loanStatus: z.enum(['active', 'closed', 'archived']),
  originalPrincipal: z.string().min(1, 'Required'),
  leftPrincipal: z.string().min(1, 'Required'),
  annualRate: z.string().min(1, 'Required'),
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
  interestMethod: z.enum(['dailyReducing', 'monthlyRest']),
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
    loanName: config.loanName ?? '',
    bankName: config.bankName ?? '',
    loanCategory: config.loanCategory ?? 'Other',
    loanStatus: config.loanStatus ?? 'active',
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
    interestMethod: config.interestMethod,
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
    loans,
    selectedLoanId,
    selectLoan,
    archiveLoan,
    deleteLoan,
  } = useLoan()
  const { mode, setTheme } = useTheme()
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [newLoanMode, setNewLoanMode] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LoanForm>({
    resolver: zodResolver(loanSchema),
  })

  useEffect(() => {
    if (!loanConfig || newLoanMode) return
    const outstanding = summary?.outstandingPrincipalPaise ?? loanConfig.seedOutstandingPaise
    reset(configToFormValues(loanConfig, outstanding))
  }, [loanConfig, summary?.outstandingPrincipalPaise, reset, newLoanMode])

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
      const baseConfig: LoanConfig = newLoanMode
        ? {
            id: generateId('loan'),
            originalPrincipalPaise,
            seedOutstandingPaise: leftPaise,
            seedOutstandingDate: today,
            annualInterestRatePercent: data.annualRate,
            monthlyEmiPaise,
            loanStartDate: data.loanStartDate,
            emiDayOfMonth: Number(data.emiDay),
            nextEmiDate: data.nextEmiDate,
            interestMethod: data.interestMethod,
            dayCountConvention: Number(data.dayCount) as 365 | 360,
            currency: 'INR',
            isSampleData: false,
            createdAt: today,
            updatedAt: today,
          }
        : loanConfig
      const nextConfig: LoanConfig = {
        ...baseConfig,
        loanName: data.loanName || undefined,
        bankName: data.bankName || undefined,
        loanCategory: data.loanCategory as LoanCategory,
        loanStatus: data.loanStatus as LoanStatus,
        originalPrincipalPaise,
        seedOutstandingPaise: leftPaise,
        seedOutstandingDate: today,
        annualInterestRatePercent: data.annualRate,
        monthlyEmiPaise,
        loanStartDate: data.loanStartDate,
        emiDayOfMonth: Number(data.emiDay),
        nextEmiDate: data.nextEmiDate,
        interestMethod: data.interestMethod,
        dayCountConvention: Number(data.dayCount) as 365 | 360,
        isSampleData: false,
      }

      const nextRates = syncRateHistoryWithAnnualRate(
        newLoanMode ? [] : rateHistory,
        data.loanStartDate,
        data.annualRate,
      )

      const nextTransactions = buildTransactionsWithOutstanding(
        newLoanMode ? [] : transactions,
        leftPaise,
        today,
      )

      try {
        await saveLoanSetup(nextConfig, nextRates, nextTransactions)
        setNewLoanMode(false)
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

  const onArchive = async () => {
    if (!selectedLoanId) return
    setSaveError(null)
    try {
      await archiveLoan(selectedLoanId)
      setArchiveOpen(false)
      setSaveMessage('Loan archived.')
    } catch {
      setSaveError('Could not archive this loan.')
    }
  }

  const onDelete = async () => {
    if (!selectedLoanId) return
    setSaveError(null)
    try {
      await deleteLoan(selectedLoanId)
      setDeleteOpen(false)
      setSaveMessage('Loan deleted.')
    } catch {
      setSaveError('Could not delete this loan.')
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle className="mb-2">Loan selection</CardTitle>
        <select
          className="field mb-3"
          value={selectedLoanId ?? ''}
          onChange={(e) => selectLoan(e.target.value)}
        >
          {loans.map((loan) => (
            <option key={loan.id} value={loan.id}>
              {loan.loanName || loan.bankName || loan.id}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            setNewLoanMode(true)
            const today = toISODate(new Date())
            reset({
              loanName: '',
              bankName: '',
              loanCategory: 'Other',
              loanStatus: 'active',
              originalPrincipal: '',
              leftPrincipal: '',
              annualRate: '',
              monthlyEmi: '',
              loanStartDate: today,
              emiDay: '1',
              nextEmiDate: today,
              dayCount: '365',
              interestMethod: 'dailyReducing',
            })
          }}
        >
          Add another loan
        </Button>
      </Card>

      <Card>
        <CardTitle className="mb-3">
          {newLoanMode ? 'New loan' : 'Your loan'}
        </CardTitle>
        <form className="space-y-3" onSubmit={onSaveLoan} noValidate>
          <FormRow label="Loan name">
            <input className="field" {...register('loanName')} />
          </FormRow>
          <FormRow label="Bank or financial institution">
            <input className="field" {...register('bankName')} />
          </FormRow>
          <FormRow label="Loan category">
            <select className="field" {...register('loanCategory')}>
              <option value="Home Loan">Home Loan</option>
              <option value="Personal Loan">Personal Loan</option>
              <option value="Car Loan">Car Loan</option>
              <option value="Education Loan">Education Loan</option>
              <option value="Business Loan">Business Loan</option>
              <option value="Gold Loan">Gold Loan</option>
              <option value="Credit Card EMI">Credit Card EMI</option>
              <option value="Other">Other</option>
            </select>
          </FormRow>
          <FormRow label="Loan status">
            <select className="field" {...register('loanStatus')}>
              <option value="active">Active</option>
              <option value="closed">Closed</option>
              <option value="archived">Archived</option>
            </select>
          </FormRow>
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
          <FormRow label="Interest method">
            <select className="field" {...register('interestMethod')}>
              <option value="dailyReducing">Daily reducing balance</option>
              <option value="monthlyRest">Monthly rest</option>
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
        <CardTitle className="mb-2">Loan management</CardTitle>
        <p className="mb-3 text-sm text-slate-500">
          Archive hides the loan from active totals. Delete removes this loan and its history.
        </p>
        <Button
          variant="secondary"
          className="mb-2 w-full"
          onClick={() => setArchiveOpen(true)}
        >
          Archive selected loan
        </Button>
        <Button
          variant="danger"
          className="w-full"
          onClick={() => setDeleteOpen(true)}
          disabled={loans.length <= 1}
        >
          Delete selected loan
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

      <Modal open={archiveOpen} title="Archive this loan?" onClose={() => setArchiveOpen(false)}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">
          This hides the loan from active dashboard totals. Its history remains on this device.
        </p>
        <Button variant="danger" className="mb-2 w-full" onClick={() => void onArchive()}>
          Archive loan
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => setArchiveOpen(false)}>
          Cancel
        </Button>
      </Modal>

      <Modal open={deleteOpen} title="Delete this loan?" onClose={() => setDeleteOpen(false)}>
        <p className="mb-4 text-sm text-slate-600 dark:text-slate-400">
          This removes the selected loan, rates and transaction history from this device.
        </p>
        <Button variant="danger" className="mb-2 w-full" onClick={() => void onDelete()}>
          Delete loan
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => setDeleteOpen(false)}>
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