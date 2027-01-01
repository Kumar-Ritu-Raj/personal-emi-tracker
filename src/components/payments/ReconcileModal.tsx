import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLoan } from '../../context/LoanContext'
import { generateId } from '../../services/storageService'
import { parseRupeeInput } from '../../utils/money'
import { toISODate } from '../../services/interestCalculator'
import { Button } from '../common/Button'
import { CurrencyInput } from '../common/CurrencyInput'
import { Modal } from '../common/Modal'

const schema = z.object({
  bankOutstanding: z.string().min(1),
  date: z.string().min(1),
  notes: z.string().optional(),
})

type Form = z.infer<typeof schema>

export function ReconcileModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { addTransaction } = useLoan()
  const { register, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { date: toISODate(new Date()) },
  })

  const onSubmit = handleSubmit(async (data) => {
    await addTransaction({
      id: generateId('recon'),
      type: 'balanceReconciliation',
      date: data.date,
      bankOutstandingPaise: parseRupeeInput(data.bankOutstanding),
      createdAt: new Date().toISOString(),
      notes: data.notes ?? 'Bank reconciliation',
    })
    onClose()
  })

  return (
    <Modal open={open} title="Reconcile bank balance" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
        Sets outstanding principal to the bank-confirmed amount on the effective date.
        Payment history is preserved.
      </p>
      <form className="space-y-3" onSubmit={onSubmit}>
        <label className="block text-sm">
          <span className="mb-1 block">Bank outstanding (₹)</span>
          <CurrencyInput {...register('bankOutstanding')} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block">Effective date</span>
          <input
            type="date"
            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
            {...register('date')}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block">Notes</span>
          <input
            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
            {...register('notes')}
          />
        </label>
        <Button type="submit" className="w-full">
          Save reconciliation
        </Button>
      </form>
    </Modal>
  )
}