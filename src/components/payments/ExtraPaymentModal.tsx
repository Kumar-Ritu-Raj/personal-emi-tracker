import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLoan } from '../../context/LoanContext'
import { generateId } from '../../services/storageService'
import { parseRupeeInput } from '../../utils/money'
import { toISODate } from '../../services/interestCalculator'
import { Button } from '../common/Button'
import { CurrencyInput } from '../common/CurrencyInput'
import { DateInput } from '../common/DateInput'
import { Modal } from '../common/Modal'

const schema = z.object({
  amount: z
    .string()
    .min(1)
    .refine((value) => parseRupeeInput(value) > 0, 'Enter an amount greater than ₹0'),
  date: z.string().min(1),
  notes: z.string().optional(),
})

type Form = z.infer<typeof schema>

export function ExtraPaymentModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { addTransaction } = useLoan()
  const [confirm, setConfirm] = useState(false)
  const { register, handleSubmit, getValues, control, reset } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { date: toISODate(new Date()) },
  })

  useEffect(() => {
    if (open) {
      reset({ date: toISODate(new Date()), amount: '', notes: '' })
      setConfirm(false)
    }
  }, [open, reset])

  const onSubmit = handleSubmit(async (data) => {
    if (!confirm) {
      setConfirm(true)
      return
    }
    await addTransaction({
      id: generateId('extra'),
      type: 'extra',
      amountPaise: parseRupeeInput(data.amount),
      date: data.date,
      createdAt: new Date().toISOString(),
      notes: data.notes ?? 'Extra prepayment',
    })
    setConfirm(false)
    onClose()
  })

  const handleClose = () => {
    setConfirm(false)
    onClose()
  }

  return (
    <Modal open={open} title="One-time payment" onClose={handleClose}>
      <form className="space-y-3" onSubmit={onSubmit}>
        {confirm ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Confirm one-time prepayment of ₹{getValues('amount')} on{' '}
            {getValues('date')}? This will not change your regular EMI.
          </p>
        ) : (
          <>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">Amount (₹)</span>
              <CurrencyInput {...register('amount')} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600 dark:text-slate-400">Date</span>
              <Controller
                name="date"
                control={control}
                render={({ field }) => <DateInput {...field} />}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">Description</span>
              <input
                className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
                {...register('notes')}
              />
            </label>
          </>
        )}
        <Button type="submit" className="w-full">
          {confirm ? 'Confirm & save' : 'Continue'}
        </Button>
        {confirm && (
          <Button variant="ghost" className="w-full" onClick={() => setConfirm(false)}>
            Back
          </Button>
        )}
      </form>
    </Modal>
  )
}