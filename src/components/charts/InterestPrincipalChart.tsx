import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts'
import { useLoan } from '../../context/LoanContext'
import { formatINRPlain } from '../../utils/money'

export function InterestPrincipalChart() {
  const { summary } = useLoan()
  if (!summary) return null

  const data = [
    {
      name: 'Paid',
      principal: summary.principalRepaidPaise / 100,
      interest: summary.totalInterestPaidPaise / 100,
    },
    {
      name: 'Remaining',
      principal: summary.outstandingPrincipalPaise / 100,
      interest: (summary.estimatedFutureInterestPaise ?? 0) / 100,
    },
  ]

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data}>
        <XAxis dataKey="name" />
        <YAxis tickFormatter={(v) => formatINRPlain(Number(v) * 100)} width={72} />
        <Tooltip formatter={(v) => formatINRPlain(Number(v) * 100)} />
        <Legend />
        <Bar dataKey="principal" name="Principal" fill="#16a34a" stackId="a" />
        <Bar dataKey="interest" name="Interest" fill="#64748b" stackId="a" />
      </BarChart>
    </ResponsiveContainer>
  )
}