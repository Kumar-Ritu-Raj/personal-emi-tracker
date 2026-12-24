import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLoan } from '../../context/LoanContext'
import { formatINR, formatPercent } from '../../utils/money'
import { formatRemainingTenure } from '../../utils/remainingTenure'
import { Card, CardTitle } from '../common/Card'
import { Num, NumText } from '../common/Num'
import { Button } from '../common/Button'
import { PaymentsPage } from '../payments/PaymentsPage'
import { SchedulePage } from '../schedule/SchedulePage'
import { SettingsPage } from '../settings/SettingsPage'
import { InterestOutlookSection } from '../dashboard/InterestOutlookSection'
import { format } from 'date-fns'

type Tab = 'overview' | 'payments' | 'interest' | 'schedule' | 'settings'

export function LoanDetailsPage() {
  const { loanId } = useParams()
  const navigate = useNavigate()
  const { selectLoan, loanConfig, summary, replay } = useLoan()
  const [tab, setTab] = useState<Tab>('overview')

  useEffect(() => {
    if (loanId) selectLoan(loanId)
  }, [loanId, selectLoan])

  if (!loanConfig || !summary) {
    return <p className="p-4 text-slate-500">Loading…</p>
  }

  const remaining = formatRemainingTenure(summary)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {loanConfig.bankName || loanConfig.loanCategory || 'Loan'}
          </p>
          <h2 className="text-xl font-semibold">
            {loanConfig.loanName || loanConfig.id}
          </h2>
        </div>
        <Button variant="ghost" onClick={() => navigate('/loans')}>
          All loans
        </Button>
      </div>

      <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        {(['overview', 'payments', 'interest', 'schedule', 'settings'] as Tab[]).map(
          (item) => (
            <button
              key={item}
              className={`min-h-11 rounded-lg px-1 text-xs capitalize ${
                tab === item
                  ? 'bg-white font-medium shadow dark:bg-slate-950'
                  : 'text-slate-500'
              }`}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ),
        )}
      </div>

      {tab === 'overview' && (
        <div className="space-y-3">
          <Card>
            <CardTitle>Outstanding principal</CardTitle>
            <p className="mt-1 text-2xl font-semibold">
              <Num>{formatINR(summary.outstandingPrincipalPaise)}</Num>
            </p>
          </Card>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Monthly EMI" value={formatINR(summary.monthlyEmiPaise)} />
            <Stat label="Interest rate" value={formatPercent(summary.currentAnnualRatePercent)} />
            <Stat label="Principal repaid" value={formatPercent(summary.principalRepaidPercent)} />
            <Stat label="Remaining" value={remaining.headline} />
            <Stat
              label="Monthly interest"
              value={formatINR(summary.monthlyInterestPaise)}
              className="col-span-2"
            />
            <Stat
              label="Estimated closure"
              value={
                summary.closureDate
                  ? format(new Date(summary.closureDate + 'T12:00:00'), 'dd MMM yyyy')
                  : '—'
              }
              className="col-span-2"
            />
          </div>
          <InterestOutlookSection />
        </div>
      )}
      {tab === 'payments' && <PaymentsPage />}
      {tab === 'interest' && <InterestHistory replay={replay} />}
      {tab === 'schedule' && <SchedulePage />}
      {tab === 'settings' && <SettingsPage />}
    </div>
  )
}

function Stat({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <Card className={className}>
      <CardTitle>{label}</CardTitle>
      <p className="mt-1 text-lg">
        <NumText text={value} />
      </p>
    </Card>
  )
}

function InterestHistory({
  replay,
}: {
  replay: ReturnType<typeof useLoan>['replay']
}) {
  const rows =
    replay?.ledger.filter(
      (row) =>
        row.type === 'accrual' ||
        row.type === 'interestCharged' ||
        row.type === 'interestCapitalized' ||
        row.type === 'interestAdjustment',
    ) ?? []
  return (
    <Card>
      <CardTitle className="mb-3">Interest history</CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No interest entries yet.</p>
      ) : (
        rows.map((row, index) => (
          <div
            key={`${row.date}-${row.transactionId ?? index}`}
            className="flex justify-between gap-3 border-t border-slate-100 py-3 text-sm first:border-t-0 dark:border-slate-800"
          >
            <div>
              <p className="font-medium">{row.description}</p>
              <p className="text-slate-500">{row.date}</p>
            </div>
            <Num>{formatINR(row.interestPaise)}</Num>
          </div>
        ))
      )}
    </Card>
  )
}
