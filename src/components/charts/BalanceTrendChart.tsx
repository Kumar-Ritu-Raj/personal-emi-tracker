import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { useLoan } from '../../context/LoanContext'
import { formatINRPlain } from '../../utils/money'

export function BalanceTrendChart() {
  const { schedule } = useLoan()
  const data = schedule.slice(0, 120).map((row) => ({
    date: row.dueDate,
    balance: row.closingPrincipalPaise / 100,
    projected: row.isProjected,
  }))

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data}>
        <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
        <YAxis tickFormatter={(v) => formatINRPlain(Number(v) * 100)} width={72} tick={{ fontSize: 10 }} />
        <Tooltip formatter={(v) => formatINRPlain(Number(v) * 100)} labelFormatter={(l) => String(l)} />
        <Line type="monotone" dataKey="balance" stroke="#16a34a" dot={false} strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  )
}