import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { PerformanceSummary } from '@shared/types'
import { cn } from '../../lib/utils'

export function TrendChart({ stats, height = 190 }: { stats: PerformanceSummary; height?: number }) {
  const data = stats.trend.map((point) => ({
    ...point,
    label: point.result,
    kda: point.kills + point.assists,
    score: Math.round((point.kills * 3 + point.assists * 2 - point.deaths * 2 + point.csPerMin * 2) * 10) / 10,
  }))
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 4, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9b5cff" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#9b5cff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.055)" strokeDasharray="2 6" />
          <XAxis dataKey="result" axisLine={false} tickLine={false} tick={{ fill: '#77778a', fontSize: 9, fontWeight: 700 }} />
          <YAxis hide domain={['dataMin - 3', 'dataMax + 5']} />
          <Tooltip
            cursor={{ stroke: 'rgba(155,92,255,0.25)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const point = payload[0]?.payload as (typeof data)[number]
              return (
                <div className="chart-tooltip">
                  <div className={cn('text-[10px] font-bold uppercase tracking-wider', point.result === 'W' ? 'text-teal' : 'text-rose')}>
                    {point.result === 'W' ? 'Victory' : 'Defeat'} · game {point.index + 1}
                  </div>
                  <div className="mt-1 font-display text-lg font-bold text-white">
                    {point.kills} / {point.deaths} / {point.assists}
                  </div>
                  <div className="mt-0.5 text-[10px] text-ghost">{point.csPerMin} CS/min · {Math.round(point.damage / 1000)}k damage</div>
                </div>
              )
            }}
          />
          <Area
            type="monotone"
            dataKey="score"
            stroke="#a879ff"
            strokeWidth={2}
            fill="url(#trend-fill)"
            dot={{ r: 2.5, fill: '#a879ff', strokeWidth: 0 }}
            activeDot={{ r: 4, fill: '#e6d9ff', strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
