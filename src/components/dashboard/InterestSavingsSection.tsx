import { useLoan } from '../../context/LoanContext'
import { formatINR } from '../../utils/money'
import { Card, CardTitle, CardValue } from '../common/Card'

export function InterestSavingsSection() {
  const { summary } = useLoan()

  if (!summary) return null

  return (
    <Card>
      <CardTitle>Total interest saved</CardTitle>
      <CardValue className="mt-1 text-2xl">
        {formatINR(summary.totalPrepaymentInterestSavedPaise)}
      </CardValue>
      <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">
        Estimated savings from one-time payments.
      </p>
    </Card>
  )
}
