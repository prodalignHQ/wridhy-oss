'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, YAxis, XAxis, Legend } from 'recharts'
import { YearlyInsight } from '@wridhy/types'

interface YearOverviewChartProps {
  data: YearlyInsight
}

export function YearOverviewChart({ data }: YearOverviewChartProps) {
  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(value)

  const formatMonth = (monthStr: string) => {
    const [year, month] = monthStr.split('-')
    return new Date(parseInt(year), parseInt(month) - 1).toLocaleDateString('en-IN', { month: 'short' })
  }

  return (
    <div className="h-[300px] w-full mt-4">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 5, right: 5, left: 10, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="month"
            tickFormatter={formatMonth}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            dy={10}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            tickFormatter={(value) => `₹${value / 1000}k`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--popover)',
              color: 'var(--popover-foreground)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
            }}
            itemStyle={{ fontSize: '12px' }}
            formatter={(value: any) => [formatCurrency(parseFloat(value)), '']}
            labelFormatter={(label: any) => formatMonth(String(label))}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconType="circle"
            wrapperStyle={{ paddingBottom: '20px', fontSize: '12px' }}
            formatter={(name) => <span className="text-muted-foreground">{name}</span>}
          />
          <Bar
            name="Income"
            dataKey="income"
            fill="var(--viz-1)"
            radius={[4, 4, 0, 0]}
            barSize={20}
          />
          <Bar
            name="Spend"
            dataKey="spend"
            fill="var(--viz-5)"
            radius={[4, 4, 0, 0]}
            barSize={20}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
