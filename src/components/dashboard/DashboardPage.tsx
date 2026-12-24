import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLoan } from '../../context/LoanContext'
import { formatINR, formatPercent } from '../../utils/money'
import { formatRemainingTenure } from '../../utils/remainingTenure'
import { Card, CardTitle, CardValue } from '../common/Card'
import { Num, NumText } from '../common/Num'
import { Button } from '../common/Button'
import type { LoanSummary } from '../../types/loan'

export function DashboardPage() {
  const { combinedSummary, allSummaries, loading, selectLoan } = useLoan()
  const navigate = useNavigate()

  const activeLoans = useMemo(
    () =>
      allSummaries.filter(
        ({ loan }) =>
          loan.loanStatus !== 'archived' && loan.loanStatus !== 'closed',
      ),
    [allSummaries],
  )

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        Loading…
      </div>
    )
  }

  const progress =
    combinedSummary.totalOriginalPrincipalPaise > 0
      ? Math.min(
          100,
          Math.max(
            0,
            (combinedSummary.totalPrincipalRepaidPaise /
              combinedSummary.totalOriginalPrincipalPaise) *
              100,
          ),
        )
      : 0

  return (
    <div className="space-y-4 pb-2">
      <Card className="border-primary/20 bg-gradient-to-br from-white to-green-50/50 dark:from-slate-900 dark:to-green-950/20">
        <CardTitle>Total outstanding</CardTitle>
        <CardValue className="text-2xl sm:text-3xl">
          {formatINR(combinedSummary.totalOutstandingPrincipalPaise)}
        </CardValue>
        <p className="mt-2 text-sm text-slate-500">
          {combinedSummary.activeLoanCount} active loan
          {combinedSummary.activeLoanCount === 1 ? '' : 's'}
        </p>
      </Card>

      <Card>
        <ProgressHeader label="Principal repaid" value={formatPercent(progress)} />
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Principal repaid only — interest is not included.
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="Monthly EMI"
          value={formatINR(combinedSummary.totalMonthlyEmiPaise)}
        />
        <Stat
          label="Principal repaid"
          value={formatINR(combinedSummary.totalPrincipalRepaidPaise)}
        />
        <Stat
          label="Interest paid"
          value={formatINR(combinedSummary.totalInterestPaidPaise)}
        />
        <Stat
          label="Future interest"
          value={formatINR(combinedSummary.totalFutureInterestPaise)}
        />
      </div>

      <Card>
        <CardTitle className="mb-3">Your loans</CardTitle>
        {activeLoans.length === 0 ? (
          <p className="text-sm text-slate-500">
            Add a loan in Settings to start tracking it.
          </p>
        ) : (
          <div className="space-y-3">
            {activeLoans.map(({ loan, summary }) => (
              <LoanCard
                key={loan.id}
                name={loan.loanName || loan.bankName || loan.id}
                bank={loan.bankName}
                summary={summary}
                onOpen={() => {
                  selectLoan(loan.id)
                  navigate('/payments')
                }}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function LoanCard({
  name,
  bank,
  summary,
  onOpen,
}: {
  name: string
  bank?: string
  summary: LoanSummary
  onOpen: () => void
}) {
  const remaining = formatRemainingTenure(summary)
  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{name}</p>
          {bank && <p className="text-sm text-slate-500">{bank}</p>}
        </div>
        <p className="text-right text-lg font-semibold">
          <Num>{formatINR(summary.outstandingPrincipalPaise)}</Num>
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-slate-500">Monthly EMI</p>
          <Num>{formatINR(summary.monthlyEmiPaise)}</Num>
        </div>
        <div>
          <p className="text-slate-500">Interest rate</p>
          <Num>{formatPercent(summary.currentAnnualRatePercent)}</Num>
        </div>
        <div>
          <p className="text-slate-500">Principal repaid</p>
          <Num>{formatPercent(summary.principalRepaidPercent)}</Num>
        </div>
        <div>
          <p className="text-slate-500">Remaining</p>
          <NumText text={remaining.headline} />
        </div>
      </div>
      <Button className="mt-3 w-full" onClick={onOpen}>
        Open loan
      </Button>
    </div>
  )
}

function Stat({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <Card>
      <CardTitle>{label}</CardTitle>
      <p className="mt-1 text-lg">
        <Num>{value}</Num>
      </p>
    </Card>
  )
}

function ProgressHeader({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span>{label}</span>
      <Num>{value}</Num>
    </div>
  )
}
