import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLoan } from '../../context/LoanContext'
import { formatINR, formatPercent } from '../../utils/money'
import { formatRemainingTenure } from '../../utils/remainingTenure'
import { Card, CardTitle, CardValue } from '../common/Card'
import { Num, NumText } from '../common/Num'
import { Button } from '../common/Button'
import { format } from 'date-fns'
import type { LoanSummary } from '../../types/loan'

type SortKey = 'outstanding' | 'emi' | 'rate' | 'closure'

export function DashboardPage() {
  const {
    combinedSummary,
    allSummaries,
    loading,
    selectLoan,
  } = useLoan()
  const navigate = useNavigate()
  const [sortBy, setSortBy] = useState<SortKey>('outstanding')

  const activeLoans = useMemo(
    () =>
      allSummaries.filter(
        ({ loan }) =>
          loan.loanStatus !== 'archived' && loan.loanStatus !== 'closed',
      ),
    [allSummaries],
  )

  const sortedLoans = useMemo(() => {
    return [...activeLoans].sort((a, b) => {
      if (sortBy === 'emi') {
        return b.summary.monthlyEmiPaise - a.summary.monthlyEmiPaise
      }
      if (sortBy === 'rate') {
        return (
          Number(b.summary.currentAnnualRatePercent) -
          Number(a.summary.currentAnnualRatePercent)
        )
      }
      if (sortBy === 'closure') {
        const aDate = a.summary.closureDate ?? '9999-12-31'
        const bDate = b.summary.closureDate ?? '9999-12-31'
        return aDate.localeCompare(bDate)
      }
      return (
        b.summary.outstandingPrincipalPaise -
        a.summary.outstandingPrincipalPaise
      )
    })
  }, [activeLoans, sortBy])

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        Loading…
      </div>
    )
  }

  const today = new Date().toISOString().slice(0, 10)
  const upcoming = activeLoans
    .filter(({ loan }) => loan.nextEmiDate >= today)
    .sort((a, b) => a.loan.nextEmiDate.localeCompare(b.loan.nextEmiDate))
  const overdue = activeLoans
    .filter(({ loan }) => loan.nextEmiDate < today)
    .sort((a, b) => a.loan.nextEmiDate.localeCompare(b.loan.nextEmiDate))

  return (
    <div className="space-y-4 pb-2">
      <Card className="border-primary/20 bg-gradient-to-br from-white to-green-50/50 dark:from-slate-900 dark:to-green-950/20">
        <CardTitle>Total outstanding across all loans</CardTitle>
        <CardValue className="text-2xl sm:text-3xl">
          {formatINR(combinedSummary.totalOutstandingPrincipalPaise)}
        </CardValue>
        <p className="mt-2 text-sm text-slate-500">
          {combinedSummary.activeLoanCount} active loan
          {combinedSummary.activeLoanCount === 1 ? '' : 's'}
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="Original loan amount"
          value={formatINR(combinedSummary.totalOriginalPrincipalPaise)}
        />
        <Stat
          label="Monthly EMI commitment"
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
          label="Estimated future interest"
          value={formatINR(combinedSummary.totalFutureInterestPaise)}
          className="col-span-2"
        />
      </div>

      {(upcoming.length > 0 || overdue.length > 0) && (
        <Card>
          <CardTitle className="mb-3">EMI calendar</CardTitle>
          {overdue.map(({ loan, summary }) => (
            <EmiRow
              key={loan.id}
              label={loan.loanName || loan.bankName || loan.id}
              date={loan.nextEmiDate}
              amount={summary.monthlyEmiPaise}
              overdue
            />
          ))}
          {upcoming.slice(0, 5).map(({ loan, summary }) => (
            <EmiRow
              key={loan.id}
              label={loan.loanName || loan.bankName || loan.id}
              date={loan.nextEmiDate}
              amount={summary.monthlyEmiPaise}
            />
          ))}
        </Card>
      )}

      <Card>
        <div className="mb-3 flex items-center justify-between gap-3">
          <CardTitle>Loans</CardTitle>
          <select
            className="field max-w-[12rem]"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="outstanding">Highest outstanding</option>
            <option value="emi">Highest EMI</option>
            <option value="rate">Highest rate</option>
            <option value="closure">Nearest closure</option>
          </select>
        </div>
        {sortedLoans.length === 0 ? (
          <p className="text-sm text-slate-500">
            Add a loan in Settings to start tracking it.
          </p>
        ) : (
          <div className="space-y-3">
            {sortedLoans.map(({ loan, summary }) => (
              <LoanCard
                key={loan.id}
                name={loan.loanName || loan.bankName || loan.id}
                bank={loan.bankName}
                summary={summary}
                onOpen={() => {
                  selectLoan(loan.id)
                  navigate(`/loans/${loan.id}`)
                }}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function EmiRow({
  label,
  date,
  amount,
  overdue = false,
}: {
  label: string
  date: string
  amount: number
  overdue?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 py-2 text-sm first:border-t-0 dark:border-slate-800">
      <div>
        <p className="font-medium">{label}</p>
        <p className={overdue ? 'text-red-600' : 'text-slate-500'}>
          {overdue ? 'Overdue · ' : ''}
          {format(new Date(date + 'T12:00:00'), 'dd MMM yyyy')}
        </p>
      </div>
      <Num>{formatINR(amount)}</Num>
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
    <Card>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{name}</p>
          {bank && <p className="text-sm text-slate-500">{bank}</p>}
        </div>
        <p className="text-right text-lg font-semibold">
          <Num>{formatINR(summary.outstandingPrincipalPaise)}</Num>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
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
      <p className="mt-3 text-sm text-slate-500">
        Closure:{' '}
        {summary.closureDate
          ? format(new Date(summary.closureDate + 'T12:00:00'), 'dd MMM yyyy')
          : '—'}
      </p>
      <Button className="mt-3 w-full" onClick={onOpen}>
        Open loan
      </Button>
    </Card>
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
