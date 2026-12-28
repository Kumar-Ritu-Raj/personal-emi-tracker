import { AlertTriangle } from 'lucide-react'
import { useLoan } from '../../context/LoanContext'
import { formatINR, formatPercent } from '../../utils/money'
import { formatRemainingTenure } from '../../utils/remainingTenure'
import { Card, CardTitle, CardValue } from '../common/Card'
import { Num, NumText } from '../common/Num'
import { InterestOutlookSection } from './InterestOutlookSection'
import { InterestSavingsSection } from './InterestSavingsSection'
import { LoanStatisticsSection } from './LoanStatisticsSection'
import { format } from 'date-fns'

export function DashboardPage() {
  const { summary, loading } = useLoan()

  if (loading || !summary) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        Loading…
      </div>
    )
  }

  const progress = Math.min(100, Math.max(0, summary.principalRepaidPercent))
  const remaining = formatRemainingTenure(summary)

  const heroCardClass =
    'border-primary/20 bg-gradient-to-br from-white to-green-50/50 dark:from-slate-900 dark:to-green-950/20'

  return (
    <div className="space-y-4 pb-2">
      <Card className={heroCardClass}>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <CardTitle>Principal outstanding</CardTitle>
            <CardValue className="text-2xl sm:text-3xl">
              {formatINR(summary.outstandingPrincipalPaise)}
            </CardValue>
          </div>
          <div className="border-slate-200/80 border-l pl-4 dark:border-slate-700/80">
            <CardTitle>Remaining</CardTitle>
            <CardValue className="text-2xl sm:text-3xl">
              <NumText text={remaining.headline} />
            </CardValue>
            {remaining.detail && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                <NumText text={remaining.detail} />
              </p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <ProgressHeader label="Loan repayment progress" value={formatPercent(progress)} />
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Principal repaid only — interest is not counted in this bar.
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Interest rate" value={formatPercent(summary.currentAnnualRatePercent)} />
        <Stat label="Monthly EMI" value={formatINR(summary.monthlyEmiPaise)} />
        <Stat
          label="Estimated closure"
          value={
            summary.insufficientEmi
              ? '—'
              : summary.closureDate
                ? format(new Date(summary.closureDate + 'T12:00:00'), 'dd MMM yyyy')
                : '—'
          }
        />
        <Stat
          label="Monthly interest (P×rate÷12)"
          value={formatINR(summary.monthlyInterestPaise, 2)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <InterestOutlookSection />
        <InterestSavingsSection />
      </div>

      <LoanStatisticsSection />

      {summary.insufficientEmi && (
        <Card className="border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex gap-2 text-sm text-amber-900 dark:text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            EMI is too low to reduce principal. Increase EMI in Settings.
          </div>
        </Card>
      )}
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