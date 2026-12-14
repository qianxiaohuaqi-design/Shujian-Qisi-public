'use client'

import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip, Legend } from 'chart.js'
import { Bar } from 'react-chartjs-2'
import { metricChart, type Metrics } from '@/lib/assessment-analytics'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

export default function AnalyticsChart<T extends Metrics>({
  rows,
  label,
  metric,
  title,
}: {
  rows: T[]
  label: (row: T) => string
  metric: 'score_rate' | 'lost_score'
  title: string
}) {
  if (!rows.length) return null
  return (
    <div className="relative my-4 h-64 print:hidden">
      <Bar
        role="img"
        aria-label={title}
        data={metricChart(rows, label, metric)}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          indexAxis: 'y',
          plugins: { legend: { display: false } },
          scales: { x: { beginAtZero: true, ...(metric === 'score_rate' ? { max: 100 } : {}) } },
        }}
      />
    </div>
  )
}
