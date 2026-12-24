import { useLoan } from '../../context/LoanContext'
import { formatINR } from '../../utils/money'
import { Card, CardTitle } from '../common/Card'
import { Num } from '../common/Num'
import { format } from 'date-fns'
import { buildEmiCalendar } from '../../services/emiCalendar'

export function EmiCalendarPage() {
  const { allSummaries, allTransactions, loading } = useLoan()
  const today = new Date().toISOString().slice(0, 10)
  const rows = buildEmiCalendar(allSummaries, allTransactions, today)

  if (loading) return <p className="p-4 text-slate-500">Loading…</p>

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>EMI calendar</CardTitle>
        <p className="mt-1 text-sm text-slate-500">
          Combined due dates and payment status for every active loan.
        </p>
      </Card>
      {rows.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-500">No active loan EMI dates.</p>
        </Card>
      ) : (
        rows.map(({ loan, summary, payment, status, remainingPaise }) => (
          <Card key={loan.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {loan.loanName || loan.bankName || loan.id}
                </p>
                <p className="text-sm text-slate-500">
                  {format(
                    new Date(loan.nextEmiDate + 'T12:00:00'),
                    'dd MMM yyyy',
                  )}
                </p>
              </div>
              <Num>{formatINR(summary.monthlyEmiPaise)}</Num>
            </div>
            <p className="mt-2 text-sm">
              <span
                className={
                  status === 'Overdue'
                    ? 'text-red-600'
                    : status === 'Paid'
                      ? 'text-green-600'
                      : 'text-slate-500'
                }
              >
                {status}
              </span>
              {payment?.type === 'emi' && payment.status !== 'missed' && (
                <span className="text-slate-500">
                  {' '}
                  · Paid {format(new Date(payment.date + 'T12:00:00'), 'dd MMM yyyy')}
                </span>
              )}
            </p>
            {remainingPaise > 0 && (
              <p className="mt-1 text-sm text-slate-500">
                Remaining <Num>{formatINR(remainingPaise)}</Num>
              </p>
            )}
          </Card>
        ))
      )}
    </div>
  )
}
