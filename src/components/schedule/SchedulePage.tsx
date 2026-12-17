import { useState } from 'react'
import { useLoan } from '../../context/LoanContext'
import { formatINR } from '../../utils/money'
import { Button } from '../common/Button'
import { Num } from '../common/Num'
import { Card, CardTitle } from '../common/Card'
import { scheduleToCsv, downloadCsv } from '../../services/amortizationCalculator'
import { PrepaymentSimulator } from './PrepaymentSimulator'
import { InterestPrincipalChart } from '../charts/InterestPrincipalChart'

export function SchedulePage() {
  const { schedule } = useLoan()
  const [expanded, setExpanded] = useState(false)

  const exportCsv = () => {
    downloadCsv('amortization-schedule.csv', scheduleToCsv(schedule))
  }

  return (
    <div className="space-y-4">
      <PrepaymentSimulator />

      <Card>
        <CardTitle className="mb-2">Interest vs principal</CardTitle>
        <InterestPrincipalChart />
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Amortization schedule</CardTitle>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setExpanded((e) => !e)}>
              {expanded ? 'Collapse' : 'Expand'}
            </Button>
            <Button variant="secondary" onClick={exportCsv}>
              Export CSV
            </Button>
          </div>
        </div>

        <div
          className={
            expanded ? 'max-h-[70vh] overflow-auto' : 'max-h-96 overflow-auto'
          }
        >
          <table className="w-full min-w-[720px] text-left text-xs sm:text-sm">
            <thead className="sticky top-0 bg-white dark:bg-slate-900">
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="p-2">#</th>
                <th className="p-2">Due</th>
                <th className="p-2">Opening</th>
                <th className="p-2">Interest</th>
                <th className="p-2">EMI</th>
                <th className="p-2">Principal</th>
                <th className="p-2">Extra</th>
                <th className="p-2">Closing</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((row) => (
                <tr
                  key={`${row.installmentNumber}-${row.dueDate}-${row.isProjected}`}
                  className={
                    row.isProjected
                      ? 'border-b border-slate-100 text-slate-500 dark:border-slate-800'
                      : 'border-b border-slate-100 dark:border-slate-800'
                  }
                >
                  <td className="p-2">
                    <Num>{row.installmentNumber}</Num>
                  </td>
                  <td className="p-2">
                    <Num>{row.dueDate}</Num>
                    {row.isProjected && (
                      <span className="ml-1 text-[10px] uppercase text-slate-400">
                        proj
                      </span>
                    )}
                  </td>
                  <td className="p-2">
                    <Num>{formatINR(row.openingPrincipalPaise)}</Num>
                  </td>
                  <td className="p-2">
                    <Num>{formatINR(row.interestAccruedPaise)}</Num>
                  </td>
                  <td className="p-2">
                    <Num>{formatINR(row.emiAmountPaise)}</Num>
                  </td>
                  <td className="p-2">
                    <Num>{formatINR(row.principalPaidPaise)}</Num>
                  </td>
                  <td className="p-2">
                    {row.extraPaymentPaise > 0 ? (
                      <Num>{formatINR(row.extraPaymentPaise)}</Num>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="p-2">
                    <Num>{formatINR(row.closingPrincipalPaise)}</Num>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Italic/grey rows are projected future installments.
        </p>
      </Card>
    </div>
  )
}
