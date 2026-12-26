import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useLoan } from '../../context/LoanContext'
import { tenureMonthsForEmi } from '../../services/emiCalculator'
import { interestSavedForExtraPayment } from '../../services/repaymentSimulator'
import { formatINR } from '../../utils/money'
import { formatRemainingMonths } from '../../utils/remainingTenure'
import { Button } from '../common/Button'
import { Card, CardTitle } from '../common/Card'
import { Modal } from '../common/Modal'
import { Num } from '../common/Num'
import type { LedgerEntry } from '../../types/loan'
import { RecordEmiModal } from './RecordEmiModal'
import { ExtraPaymentModal } from './ExtraPaymentModal'
import { InterestAdjustmentModal } from './InterestAdjustmentModal'

const TYPE_LABELS: Record<string, string> = {
  emi: 'EMI',
  extra: 'One-time',
  interestAdjustment: 'Bank interest',
  balanceReconciliation: 'Balance update',
}

export function PaymentsPage() {
  const {
    replay,
    removeTransaction,
    loanConfig,
    rateHistory,
    emiConfigHistory,
    transactions,
  } = useLoan()
  const [emiOpen, setEmiOpen] = useState(false)
  const [extraOpen, setExtraOpen] = useState(false)
  const [adjOpen, setAdjOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<LedgerEntry | null>(null)

  const history = useMemo(() => {
    return (replay?.ledger ?? [])
      .filter(
        (l) =>
          l.type !== 'opening' &&
          l.type !== 'accrual' &&
          l.type !== 'balanceReconciliation',
      )
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [replay?.ledger])

  const extraInterestSavedPaise = useMemo(() => {
    const map = new Map<string, number>()
    if (!loanConfig) return map
    for (const tx of transactions) {
      if (tx.type !== 'extra' || !tx.id) continue
      const saved = interestSavedForExtraPayment(
        loanConfig,
        rateHistory,
        emiConfigHistory,
        transactions,
        tx.id,
      )
      if (saved != null && saved > 0) map.set(tx.id, saved)
    }
    return map
  }, [loanConfig, rateHistory, emiConfigHistory, transactions])

  return (
    <div className="space-y-4">
      <div className="grid gap-3">
        <ActionCard
          title="Monthly EMI payment"
          description="Regular monthly amount you pay the bank."
          onClick={() => setEmiOpen(true)}
        />
        <ActionCard
          title="One-time payment"
          description="Extra prepayment to the bank (not part of monthly EMI)."
          onClick={() => setExtraOpen(true)}
          variant="secondary"
        />
        <ActionCard
          title="Bank interest on EMI"
          description="Interest the bank adds to your loan (principal goes up). Record before EMI."
          onClick={() => setAdjOpen(true)}
          variant="secondary"
        />
      </div>

      <Card>
        <CardTitle className="mb-1">Payment history</CardTitle>
        <p className="mb-3 text-xs text-slate-500">
          One-time payments: principal reduced is separate. Interest saved is interest only (not
          including the prepayment amount).
        </p>
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">No payments recorded yet.</p>
        ) : (
          <ul className="space-y-2">
            {history.map((row) => (
              <li
                key={`${row.date}-${row.transactionId ?? row.type}`}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 text-sm dark:border-slate-800 dark:bg-slate-900/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Num className="text-sm">
                      {format(parseISO(row.date), 'dd/MM/yy')}
                    </Num>
                    <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {TYPE_LABELS[row.type] ?? row.description}
                    </span>
                  </div>
                  {row.transactionId && (
                    <Button
                      variant="ghost"
                      className="min-h-7 shrink-0 px-2 text-xs text-red-600"
                      onClick={() => setDeleteTarget(row)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
                <div className="mt-1">
                  <p className="text-slate-500">
                    {row.type === 'interestAdjustment' ? (
                      <>
                        Interest on principal: +<Num>{formatINR(row.amountPaise)}</Num>
                        {' · '}Left balance:{' '}
                        <Num>{formatINR(row.closingPrincipalPaise)}</Num>
                        {' · '}
                        Remaining:{' '}
                        <Num>
                          {formatRemainingMonths(
                            tenureMonthsForEmi(
                              row.closingPrincipalPaise,
                              replay?.currentRatePercent ?? '0',
                              replay?.currentEmiPaise ?? 0,
                            ),
                          )}
                        </Num>
                      </>
                    ) : row.type === 'extra' ? (
                      <>
                        One-time: −<Num>
                          {formatINR(row.principalPaise || row.amountPaise)}
                        </Num>
                        {row.transactionId &&
                        extraInterestSavedPaise.has(row.transactionId) ? (
                          <>
                            {' '}
                            ·{' '}
                            Interest saved (est.):{' '}
                            <Num>
                              {formatINR(extraInterestSavedPaise.get(row.transactionId)!)}
                            </Num>
                          </>
                        ) : null}
                        {' · '}
                        Left balance:{' '}
                        <Num>{formatINR(row.closingPrincipalPaise)}</Num>
                        {' · '}
                        Remaining:{' '}
                        <Num>
                          {formatRemainingMonths(
                            tenureMonthsForEmi(
                              row.closingPrincipalPaise,
                              replay?.currentRatePercent ?? '0',
                              replay?.currentEmiPaise ?? 0,
                            ),
                          )}
                        </Num>
                      </>
                    ) : row.type === 'emi' ? (
                      <>
                        EMI: −<Num>
                          {formatINR(row.principalPaise || row.amountPaise)}
                        </Num>
                        {' · '}Left balance:{' '}
                        <Num>{formatINR(row.closingPrincipalPaise)}</Num>
                        {' · '}
                        Remaining:{' '}
                        <Num>
                          {formatRemainingMonths(
                            tenureMonthsForEmi(
                              row.closingPrincipalPaise,
                              replay?.currentRatePercent ?? '0',
                              replay?.currentEmiPaise ?? 0,
                            ),
                          )}
                        </Num>
                      </>
                    ) : (
                      <>
                        Paid <Num>{formatINR(row.amountPaise)}</Num> · Left balance{' '}
                        <Num>{formatINR(row.closingPrincipalPaise)}</Num>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={deleteTarget != null}
        title="Delete this record?"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <>
            <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
              This removes the entry from your history and recalculates your outstanding principal.
              You cannot undo this.
            </p>
            <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
              <span className="font-medium">
                {TYPE_LABELS[deleteTarget.type] ?? deleteTarget.description}
              </span>
              <br />
              <Num className="text-slate-500">{deleteTarget.date}</Num>
            </p>
            <Button
              variant="danger"
              className="mb-2 w-full"
              onClick={() => {
                if (deleteTarget.transactionId) {
                  void removeTransaction(deleteTarget.transactionId)
                }
                setDeleteTarget(null)
              }}
            >
              Yes, delete
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
          </>
        )}
      </Modal>

      <RecordEmiModal open={emiOpen} onClose={() => setEmiOpen(false)} />
      <ExtraPaymentModal open={extraOpen} onClose={() => setExtraOpen(false)} />
      <InterestAdjustmentModal open={adjOpen} onClose={() => setAdjOpen(false)} />
    </div>
  )
}

function ActionCard({
  title,
  description,
  onClick,
  variant = 'primary',
}: {
  title: string
  description: string
  onClick: () => void
  variant?: 'primary' | 'secondary'
}) {
  return (
    <Card className="flex flex-col gap-2">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      <Button variant={variant} className="w-full" onClick={onClick}>
        Add
      </Button>
    </Card>
  )
}