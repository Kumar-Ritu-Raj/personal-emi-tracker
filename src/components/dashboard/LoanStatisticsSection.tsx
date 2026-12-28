import { useMemo } from 'react'
import { format } from 'date-fns'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type DefaultLegendContentProps,
  type TooltipContentProps,
} from 'recharts'
import { useLoan } from '../../context/LoanContext'
import { projectLoanClosure } from '../../services/loanProjection'
import { formatINR, formatINRPlain } from '../../utils/money'
import { Card, CardTitle, CardValue } from '../common/Card'
import { Num } from '../common/Num'

interface HistoryPoint {
  date: string
  principal: number
  cumulativeInterest: number
  fullInterest: number | null
  emi: number
  extra: number
  bankInterest: number
}

export function LoanStatisticsSection() {
  const {
    replay,
    summary,
    loanConfig,
    rateHistory,
    emiConfigHistory,
  } = useLoan()

  const history = useMemo(() => {
    if (!replay) return []

    const points = new Map<string, HistoryPoint>()
    let cumulativeInterest = 0

    for (const entry of replay.ledger) {
      const existing = points.get(entry.date)
      const point = existing ?? {
        date: entry.date,
        principal: entry.closingPrincipalPaise,
        cumulativeInterest: 0,
        fullInterest: null,
        emi: 0,
        extra: 0,
        bankInterest: 0,
      }

      point.principal = entry.closingPrincipalPaise
      if (entry.type === 'interestAdjustment') {
        cumulativeInterest += entry.interestPaise
        point.bankInterest += entry.amountPaise
      } else if (entry.type === 'emi') {
        point.emi += entry.amountPaise
      } else if (entry.type === 'extra') {
        point.extra += entry.amountPaise
      }

      point.cumulativeInterest = cumulativeInterest
      points.set(entry.date, point)
    }

    const historyPoints = [...points.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    )

    if (!loanConfig) return historyPoints

    return historyPoints.map((point) => {
      const projection = projectLoanClosure(
        loanConfig,
        rateHistory,
        emiConfigHistory,
        {
          ...replay,
          summary: {
            ...replay.summary,
            outstandingPrincipalPaise: point.principal,
          },
        },
        point.date,
      )

      return {
        ...point,
        fullInterest: projection.insufficientEmi
          ? null
          : projection.totalFutureInterestPaise,
      }
    })
  }, [replay, loanConfig, rateHistory, emiConfigHistory])

  const paymentTotals = useMemo(
    () =>
      history.reduce(
        (totals, point) => ({
          emi: totals.emi + point.emi,
          extra: totals.extra + point.extra,
          bankInterest: totals.bankInterest + point.bankInterest,
        }),
        { emi: 0, extra: 0, bankInterest: 0 },
      ),
    [history],
  )

  const latestHistoryValues = useMemo(() => {
    const latest = history[history.length - 1]
    if (!latest) return null

    return {
      principal: latest.principal,
      fullInterest: latest.fullInterest,
      cumulativeInterest: latest.cumulativeInterest,
    }
  }, [history])

  if (!replay || !summary) return null

  const emiPaid = replay.ledger
    .filter((entry) => entry.type === 'emi')
    .reduce((total, entry) => total + entry.amountPaise, 0)
  const totalInterest =
    summary.estimatedFutureInterestPaise != null
      ? summary.totalInterestPaidPaise + summary.estimatedFutureInterestPaise
      : null
  const closureDate = summary.closureDate
    ? format(new Date(`${summary.closureDate}T12:00:00`), 'dd MMM yyyy')
    : '—'
  const timeToClose =
    summary.remainingDays != null
      ? `${summary.remainingDays.toLocaleString('en-IN')} days`
      : '—'

  return (
    <section className="space-y-3" aria-labelledby="loan-statistics-title">
      <div>
        <h2 id="loan-statistics-title" className="text-lg font-semibold">
          Loan statistics
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Full transaction history and projections calculated from current principal and rate.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Statistic
          label="Principal outstanding"
          value={formatINR(summary.outstandingPrincipalPaise)}
        />
        <Statistic
          label="Total EMI paid"
          value={formatINR(emiPaid)}
        />
        <Statistic
          label="One-time payments"
          value={formatINR(summary.totalExtraPaymentsPaise)}
        />
        <Statistic
          label="Total interest"
          value={totalInterest != null ? formatINR(totalInterest) : '—'}
        />
        <Statistic
          label="EMIs to close"
          value={
            summary.remainingMonths != null
              ? `${summary.remainingMonths.toLocaleString('en-IN')} EMIs`
              : '—'
          }
        />
        <Statistic label="Time to close" value={timeToClose} />
      </div>

      <Card>
        <CardTitle>Principal and interest history</CardTitle>
        <p className="mt-1 text-xs text-slate-500">
          Principal balance, full interest remaining, and cumulative bank interest entered.
        </p>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10 }}
                tickFormatter={formatDateTick}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10 }}
                tickFormatter={(value) => formatINRPlain(Number(value))}
                width={72}
              />
              <Tooltip
                content={(props) => (
                  <ChartTooltip
                    {...props}
                    order={[
                      'principal',
                      'fullInterest',
                      'cumulativeInterest',
                    ]}
                  />
                )}
              />
              <Legend
                content={(props) => (
                  <HistoryLegend
                    {...props}
                    values={latestHistoryValues}
                  />
                )}
              />
              <Line
                type="monotone"
                dataKey="principal"
                name="Left Principal"
                stroke="#16a34a"
                strokeWidth={2}
                dot={history.length < 40}
              />
              <Line
                type="monotone"
                dataKey="fullInterest"
                name="Left Full Interest"
                stroke="#2563eb"
                strokeWidth={2}
                dot={history.length < 40}
              />
              <Line
                type="monotone"
                dataKey="cumulativeInterest"
                name="Bank interest"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={history.length < 40}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardTitle>Payment history by type</CardTitle>
        <p className="mt-1 text-xs text-slate-500">
          EMI, one-time, and bank interest amounts on each date.
        </p>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={history}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10 }}
                tickFormatter={formatDateTick}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10 }}
                tickFormatter={(value) => formatINRPlain(Number(value))}
                width={72}
              />
              <Tooltip
                content={(props) => (
                  <ChartTooltip
                    {...props}
                    order={[
                      'emi',
                      'extra',
                      'bankInterest',
                    ]}
                  />
                )}
              />
              <Legend
                formatter={(value, entry) => {
                  const dataKey = String(entry.dataKey)
                  const total =
                    dataKey === 'emi'
                      ? paymentTotals.emi
                      : dataKey === 'extra'
                        ? paymentTotals.extra
                        : dataKey === 'bankInterest'
                          ? paymentTotals.bankInterest
                          : 0
                  return `${String(value)}: ${formatINR(total)}`
                }}
              />
              <Bar dataKey="emi" name="EMI" fill="#16a34a" />
              <Bar dataKey="extra" name="One-time" fill="#2563eb" />
              <Bar dataKey="bankInterest" name="Bank interest" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card>
        <CardTitle>Estimated closure</CardTitle>
        <CardValue className="mt-1 text-2xl">{closureDate}</CardValue>
        <p className="mt-1 text-xs text-slate-500">
          Based on the current principal, rate, and monthly EMI.
        </p>
      </Card>
    </section>
  )
}

function Statistic({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardTitle>{label}</CardTitle>
      <p className="mt-1 text-lg">
        <Num>{value}</Num>
      </p>
    </Card>
  )
}

function formatDateTick(value: string) {
  return format(new Date(`${value}T12:00:00`), 'dd MMM')
}

function formatDateLabel(value: string) {
  return format(new Date(`${value}T12:00:00`), 'dd MMM yyyy')
}

function HistoryLegend({
  payload,
  values,
}: DefaultLegendContentProps & {
  values: {
    principal: number
    fullInterest: number | null
    cumulativeInterest: number
  } | null
}) {
  if (!payload) return null

  return (
    <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
      {payload.map((item) => {
        const dataKey = String(item.dataKey)
        const amount =
          dataKey === 'principal'
            ? values?.principal
            : dataKey === 'fullInterest'
              ? values?.fullInterest
              : dataKey === 'cumulativeInterest'
                ? values?.cumulativeInterest
                : null

        return (
          <span
            key={dataKey}
            className="inline-flex items-center"
            style={{ color: item.color }}
          >
            <span aria-hidden="true" className="mr-1 font-bold">
              →
            </span>
            {String(item.value)}:{' '}
            {amount != null ? formatINR(amount) : '—'}
          </span>
        )
      })}
    </div>
  )
}

function ChartTooltip({
  active,
  payload,
  label,
  order,
}: TooltipContentProps & { order: string[] }) {
  if (!active || !payload?.length) return null

  const orderedPayload = [...payload].sort(
    (a, b) =>
      order.indexOf(String(a.dataKey)) - order.indexOf(String(b.dataKey)),
  )

  return (
    <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs shadow">
      <p className="mb-1 font-medium text-slate-600">
        {formatDateLabel(String(label))}
      </p>
      {orderedPayload.map((item) => (
        <p key={String(item.dataKey)} style={{ color: item.color }}>
          {String(item.name)}: {formatINRPlain(Number(item.value))}
        </p>
      ))}
    </div>
  )
}
