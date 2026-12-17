import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from 'recharts'
import type { LoanSummary } from '../../types/loan'
import { formatINRPlain } from '../../utils/money'

const COLORS = ['#16a34a', '#94a3b8', '#e2e8f0']

export function PrincipalChart({ summary }: { summary: LoanSummary }) {
  const data = [
    { name: 'Repaid', value: summary.principalRepaidPaise },
    { name: 'Remaining', value: summary.outstandingPrincipalPaise },
  ].filter((d) => d.value > 0)

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80}>
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => formatINRPlain(Number(v))} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  )
}