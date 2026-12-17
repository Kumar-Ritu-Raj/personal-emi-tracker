import { useMemo, useState } from 'react'
import { useLoan } from '../../context/LoanContext'
import {
  simulatePrepayment,
  type SimulatorScenario,
} from '../../services/repaymentSimulator'
import { formatINR } from '../../utils/money'
import { toISODate } from '../../services/interestCalculator'
import { parseRupeeInput } from '../../utils/money'
import { Card, CardTitle } from '../common/Card'
import { CurrencyInput } from '../common/CurrencyInput'
import { Button } from '../common/Button'
import { Num } from '../common/Num'

export function PrepaymentSimulator() {
  const { loanConfig, rateHistory, emiConfigHistory, transactions } = useLoan()
  const [amount, setAmount] = useState('50000')
  const [date, setDate] = useState(toISODate(new Date()))
  const [scenario, setScenario] = useState<SimulatorScenario>('reduceTenure')
  const [tenure, setTenure] = useState('240')

  const result = useMemo(() => {
    if (!loanConfig) return null
    return simulatePrepayment({
      config: loanConfig,
      rateHistory,
      emiConfigHistory,
      transactions,
      hypotheticalPrepaymentPaise: parseRupeeInput(amount || '0'),
      prepaymentDate: date,
      scenario,
      targetTenureMonths: scenario === 'reduceEmi' ? parseInt(tenure, 10) : undefined,
    })
  }, [
    loanConfig,
    rateHistory,
    emiConfigHistory,
    transactions,
    amount,
    date,
    scenario,
    tenure,
  ])

  if (!loanConfig || !result) return null

  return (
    <Card className="border-dashed border-primary/40">
      <CardTitle className="mb-1">Prepayment simulator</CardTitle>
      <p className="mb-3 text-xs text-slate-500">
        Hypothetical only — nothing is saved until you record a real extra payment.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Extra amount (₹)
          <CurrencyInput value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="text-sm">
          Payment date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant={scenario === 'reduceTenure' ? 'primary' : 'secondary'}
          onClick={() => setScenario('reduceTenure')}
        >
          Keep EMI, shorten tenure
        </Button>
        <Button
          variant={scenario === 'reduceEmi' ? 'primary' : 'secondary'}
          onClick={() => setScenario('reduceEmi')}
        >
          Reduce EMI (fixed tenure)
        </Button>
      </div>
      {scenario === 'reduceEmi' && (
        <label className="mt-2 block text-sm">
          Target remaining tenure (months)
          <input
            type="number"
            value={tenure}
            onChange={(e) => setTenure(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 dark:border-slate-700 dark:bg-slate-950"
          />
        </label>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1">Metric</th>
              <th className="py-1">Current</th>
              <th className="py-1">After prepay</th>
            </tr>
          </thead>
          <tbody>
            <SimRow
              label="Outstanding"
              a={formatINR(result.current.outstandingPaise)}
              b={formatINR(result.after.outstandingPaise)}
            />
            <SimRow
              label="Closure"
              a={result.current.closureDate ?? '—'}
              b={result.after.closureDate ?? '—'}
            />
            <SimRow
              label="Installments left"
              a={String(result.current.remainingInstallments)}
              b={String(result.after.remainingInstallments)}
            />
            <SimRow
              label="Future interest"
              a={formatINR(result.current.futureInterestPaise)}
              b={formatINR(result.after.futureInterestPaise)}
            />
            {result.after.newEmiPaise != null && (
              <SimRow
                label="New EMI"
                a={formatINR(loanConfig.monthlyEmiPaise)}
                b={formatINR(result.after.newEmiPaise)}
              />
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm">
        Interest saved: <Num>{formatINR(result.interestSavedPaise)}</Num> · Months saved:{' '}
        <Num>{result.monthsSaved}</Num>
      </p>
    </Card>
  )
}

function SimRow({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <td className="py-2">{label}</td>
      <td className="py-2">
        <Num>{a}</Num>
      </td>
      <td className="py-2">
        <Num>{b}</Num>
      </td>
    </tr>
  )
}
