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
          <div className="space-y-2">
            {schedule.map((row) => (
              <div
                key={`${row.installmentNumber}-${row.dueDate}-${row.isProjected}`}
                className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800"
              >
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-medium">
                    EMI <Num>{row.installmentNumber}</Num>
                  </p>
                  <p className="text-slate-500">
                    <Num>{row.dueDate}</Num>
                    {row.isProjected && ' · projected'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <Metric label="Opening" value={formatINR(row.openingPrincipalPaise)} />
                  <Metric label="Interest" value={formatINR(row.interestAccruedPaise)} />
                  <Metric label="EMI" value={formatINR(row.emiAmountPaise)} />
                  <Metric label="Principal" value={formatINR(row.principalPaidPaise)} />
                  <Metric label="Extra" value={formatINR(row.extraPaymentPaise)} />
                  <Metric label="Closing" value={formatINR(row.closingPrincipalPaise)} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Italic/grey rows are projected future installments.
        </p>
      </Card>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-slate-500">{label}</p>
      <Num>{value}</Num>
    </div>
  )
}
