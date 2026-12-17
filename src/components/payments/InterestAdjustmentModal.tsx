import { useEffect } from 'react'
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
  amount: z.string().min(1),
  date: z.string().min(1),
  replaceAccrual: z.boolean().optional(),
  notes: z.string().optional(),
})

type Form = z.infer<typeof schema>

export function InterestAdjustmentModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { addTransaction } = useLoan()
  const { register, handleSubmit, control, reset } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { date: toISODate(new Date()), replaceAccrual: true },
  })

  useEffect(() => {
    if (open) {
      reset({ date: toISODate(new Date()), replaceAccrual: true, amount: '', notes: '' })
    }
  }, [open, reset])

  const onSubmit = handleSubmit(async (data) => {
    await addTransaction({
      id: generateId('intadj'),
      type: 'interestAdjustment',
      amountPaise: parseRupeeInput(data.amount),
      date: data.date,
      replaceAccrual: data.replaceAccrual !== false,
      notes: data.notes ?? 'Bank interest capitalized onto principal',
    })
    onClose()
  })

  return (
    <Modal open={open} title="Bank interest on EMI" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
        Enter the interest the bank added for this EMI period. This increases your
        outstanding principal. Then record your monthly EMI payment to reduce principal.
      </p>
      <form className="space-y-3" onSubmit={onSubmit}>
        <label className="block text-sm">
          <span className="mb-1 block">Amount (₹)</span>
          <CurrencyInput {...register('amount')} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block">Date</span>
          <Controller
            name="date"
            control={control}
            render={({ field }) => <DateInput {...field} />}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...register('replaceAccrual')} />
          Use bank figure only (do not add engine accrual for this date)
        </label>
        <label className="block text-sm">
          <span className="mb-1 block">Notes</span>
          <input
            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
            {...register('notes')}
          />
        </label>
        <Button type="submit" className="w-full">
          Save adjustment
        </Button>
      </form>
    </Modal>
  )
}