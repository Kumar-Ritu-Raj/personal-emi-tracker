import { useMemo } from 'react'
import { useLoan } from '../../context/LoanContext'
import { formatINR } from '../../utils/money'
import { Card, CardTitle, CardValue } from '../common/Card'

/** Display-only interest totals — does not affect stored balances. */
export function InterestOutlookSection() {
  const { replay, projection, summary } = useLoan()

  const totals = useMemo(() => {
    if (!replay || !summary) return null
    const future =
      projection && !projection.insufficientEmi
        ? projection.totalFutureInterestPaise
        : null
    return { futureInterestPaise: future }
  }, [replay, projection, summary])

  if (!summary || !replay || !totals) return null
  const { futureInterestPaise } = totals
  if (futureInterestPaise == null && replay.summary.totalInterestPaidPaise === 0) {
    return null
  }

  return (
    <Card>
      <CardTitle>Total interest left</CardTitle>
      <CardValue className="mt-1 text-2xl">
        {futureInterestPaise != null ? formatINR(futureInterestPaise) : '—'}
      </CardValue>
      <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">
        Estimated interest until loan closes.
      </p>
      {summary.insufficientEmi && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
          Cannot estimate — EMI is too low for this rate.
        </p>
      )}
    </Card>
  )
}