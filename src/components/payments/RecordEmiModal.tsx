import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLoan } from '../../context/LoanContext'
import { generateId } from '../../services/storageService'
import { parseRupeeInput, paiseToRupees } from '../../utils/money'
import { toISODate } from '../../services/interestCalculator'
import { Button } from '../common/Button'
import { CurrencyInput } from '../common/CurrencyInput'
import { DateInput } from '../common/DateInput'
import { Modal } from '../common/Modal'

const schema = z
  .object({
    amount: z.string().min(1),
    date: z.string().min(1),
    status: z.enum(['paid', 'partial', 'missed', 'delayed']),
    notes: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== 'missed' && parseRupeeInput(data.amount) <= 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter an EMI amount greater than ₹0',
        path: ['amount'],
      })
    }
  })

type Form = z.infer<typeof schema>

export function RecordEmiModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { loanConfig, addTransaction } = useLoan()
  const defaultAmount = loanConfig
    ? paiseToRupees(loanConfig.monthlyEmiPaise).toString()
    : ''

  const { register, handleSubmit, reset, control } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: defaultAmount,
      date: toISODate(new Date()),
      status: 'paid',
    },
  })

  useEffect(() => {
    if (open) {
      reset({
        amount: defaultAmount,
        date: toISODate(new Date()),
        status: 'paid',
        notes: '',
      })
    }
  }, [open, reset, defaultAmount])

  const onSubmit = handleSubmit(async (data) => {
    const amountPaise =
      data.status === 'missed' ? 0 : parseRupeeInput(data.amount)
    await addTransaction({
      id: generateId('emi'),
      type: 'emi',
      amountPaise,
      date: data.date,
      createdAt: new Date().toISOString(),
      status: data.status,
      notes: data.notes,
    })
    reset()
    onClose()
  })

  return (
    <Modal open={open} title="Monthly EMI payment" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-500">
        Enter the exact EMI amount paid. It reduces principal by that exact amount.
        A missed EMI reduces principal by ₹0.
        Record <strong>Bank interest on EMI</strong> separately if the bank added interest.
      </p>
      <form className="space-y-3" onSubmit={onSubmit}>
        <Field label="Amount (₹)">
          <CurrencyInput {...register('amount')} />
        </Field>
        <Field label="Payment date">
          <Controller
            name="date"
            control={control}
            render={({ field }) => <DateInput {...field} />}
          />
        </Field>
        <Field label="Status">
          <select
            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
            {...register('status')}
          >
            <option value="paid">Paid</option>
            <option value="partial">Partially paid</option>
            <option value="delayed">Delayed</option>
            <option value="missed">Missed</option>
          </select>
        </Field>
        <Field label="Notes">
          <input
            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
            {...register('notes')}
          />
        </Field>
        <Button type="submit" className="w-full">
          Save EMI
        </Button>
      </form>
    </Modal>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-600 dark:text-slate-400">{label}</span>
      {children}
    </label>
  )
}