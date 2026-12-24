import { useNavigate } from 'react-router-dom'
import { useLoan } from '../../context/LoanContext'
import { formatINR, formatPercent } from '../../utils/money'
import { formatRemainingTenure } from '../../utils/remainingTenure'
import { Card, CardTitle } from '../common/Card'
import { Num, NumText } from '../common/Num'
import { Button } from '../common/Button'

export function LoanListPage() {
  const { allSummaries, loading, selectLoan } = useLoan()
  const navigate = useNavigate()
  const active = allSummaries.filter(
    ({ loan }) => loan.loanStatus !== 'archived' && loan.loanStatus !== 'closed',
  )

  if (loading) return <p className="p-4 text-slate-500">Loading…</p>

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>Loans</CardTitle>
        <p className="mt-1 text-sm text-slate-500">
          Each loan has its own principal, rate, EMI and transaction history.
        </p>
      </Card>
      {active.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-500">
            No active loans. Add one in Settings.
          </p>
        </Card>
      ) : (
        active.map(({ loan, summary }) => {
          const remaining = formatRemainingTenure(summary)
          return (
            <Card key={loan.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {loan.loanName || loan.bankName || loan.id}
                  </p>
                  {loan.bankName && (
                    <p className="text-sm text-slate-500">{loan.bankName}</p>
                  )}
                </div>
                <p className="text-lg font-semibold">
                  <Num>{formatINR(summary.outstandingPrincipalPaise)}</Num>
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-slate-500">EMI</p>
                  <Num>{formatINR(summary.monthlyEmiPaise)}</Num>
                </div>
                <div>
                  <p className="text-slate-500">Rate</p>
                  <Num>{formatPercent(summary.currentAnnualRatePercent)}</Num>
                </div>
                <div>
                  <p className="text-slate-500">Repaid</p>
                  <Num>{formatPercent(summary.principalRepaidPercent)}</Num>
                </div>
                <div>
                  <p className="text-slate-500">Remaining</p>
                  <NumText text={remaining.headline} />
                </div>
              </div>
              <Button
                className="mt-3 w-full"
                onClick={() => {
                  selectLoan(loan.id)
                  navigate(`/loans/${loan.id}`)
                }}
              >
                Open loan
              </Button>
            </Card>
          )
        })
      )}
    </div>
  )
}
