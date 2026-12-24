import { useMemo, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { usePrefs } from '../state'
import type { EquityPoint, MonthBucket } from '../lib/stats'
import { prefersReducedMotion } from '../lib/motion'
import { fmtDate, fmtMonth, fmtPct, fmtR } from '../lib/format'

const axis = { stroke: 'var(--faint)', fontSize: 11, tickLine: false, axisLine: false } as const

function TipBox({ children }: { children: ReactNode }) {
  return <div className="num min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-[12px] shadow-xl shadow-black/20">{children}</div>
}
function TipRow({ k, v, className }: { k: string; v: string; className?: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="font-sans text-muted">{k}</span>
      <span className={className}>{v}</span>
    </div>
  )
}

export function EquityChart({ data }: { data: EquityPoint[] }) {
  const { t, lang } = usePrefs()
  const [lo, hi] = useMemo(() => {
    const ys = data.map((d) => d.equity)
    return [Math.floor(Math.min(0, ...ys)), Math.ceil(Math.max(0, ...ys))]
  }, [data])

  return (
    <div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -8 }} syncId="equity">
            <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="0" />
            <XAxis dataKey="i" {...axis} hide />
            <YAxis {...axis} domain={[lo, hi]} tickFormatter={(v) => fmtR(v, { sign: true })} width={52} />
            <ReferenceLine y={0} stroke="var(--line-strong)" />
            <Tooltip
              cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as EquityPoint | undefined
                if (!active || !p || p.i === 0) return null
                return (
                  <TipBox>
                    <div className="mb-1 font-sans text-fg">
                      {t('chart.trade')} #{p.n} <span className="text-muted">· {fmtDate(p.date, lang, true)}</span>
                    </div>
                    <TipRow k="R" v={fmtR(p.r)} className={p.r > 0 ? 'text-pos' : p.r < 0 ? 'text-neg' : ''} />
                    <TipRow k={t('kpi.netR')} v={fmtR(p.equity)} />
                    <TipRow k={t('chart.drawdown')} v={fmtR(p.drawdown)} />
                  </TipBox>
                )
              }}
            />
            <Area
              type="linear"
              dataKey="equity"
              stroke="var(--chart-line)"
              strokeWidth={2}
              fill="var(--chart-fill)"
              activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2, fill: 'var(--chart-line)' }}
              isAnimationActive={!prefersReducedMotion()}
              animationDuration={900}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="h-20 border-t border-line/60">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 6, right: 16, bottom: 0, left: -8 }} syncId="equity">
            <XAxis dataKey="i" {...axis} hide />
            <YAxis {...axis} tickFormatter={(v) => fmtR(v)} width={52} tickCount={2} domain={['dataMin', 0]} />
            <Tooltip cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }} content={() => null} />
            <Area type="stepAfter" dataKey="drawdown" stroke="var(--neg)" strokeWidth={1.5} fill="var(--neg)" fillOpacity={0.12} isAnimationActive={!prefersReducedMotion()} animationDuration={900} animationEasing="ease-out" activeDot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Bar with its rounded end pointing away from zero, flat on the baseline. */
function SignedBar(props: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  const { x = 0, y = 0, width = 0, fill } = props
  let { height = 0 } = props
  let top = y
  if (height < 0) {
    top = y + height
    height = -height
  }
  if (height < 1) return <rect x={x} y={top} width={width} height={1} fill={fill} />
  const r = Math.min(4, width / 2, height)
  const neg = (props as { value?: number }).value !== undefined && (props as { value: number }).value < 0
  const d = neg
    ? `M${x},${top} h${width} v${height - r} q0,${r} -${r},${r} h-${width - 2 * r} q-${r},0 -${r},-${r} Z`
    : `M${x},${top + height} v-${height - r} q0,-${r} ${r},-${r} h${width - 2 * r} q${r},0 ${r},${r} v${height - r} Z`
  return <path d={d} fill={fill} />
}

export function MonthlyChart({ data }: { data: MonthBucket[] }) {
  const { t, lang } = usePrefs()
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -8 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="month" {...axis} tickFormatter={(m) => fmtMonth(m, lang)} />
          <YAxis {...axis} tickFormatter={(v) => fmtR(v)} width={52} />
          <ReferenceLine y={0} stroke="var(--line-strong)" />
          <Tooltip
            cursor={{ fill: 'var(--raised)', stroke: 'none' }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as MonthBucket | undefined
              if (!active || !p) return null
              return (
                <TipBox>
                  <div className="mb-1 font-sans text-fg capitalize">{fmtMonth(p.month, lang)}</div>
                  <TipRow k="R" v={fmtR(p.r)} className={p.r > 0 ? 'text-pos' : p.r < 0 ? 'text-neg' : ''} />
                  <TipRow k={t('kpi.trades')} v={String(p.trades)} />
                  <TipRow k={t('kpi.winRate')} v={fmtPct(p.winRate)} />
                </TipBox>
              )
            }}
          />
          <Bar dataKey="r" shape={SignedBar} isAnimationActive={!prefersReducedMotion()} animationDuration={600} animationEasing="ease-out" maxBarSize={36}>
            {data.map((d) => (
              <Cell key={d.month} fill={d.r >= 0 ? 'var(--pos)' : 'var(--neg)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export interface ComparePoint extends EquityPoint {
  x: number // trade index, or a timestamp on a date axis
}

/** Small equity curve for side-by-side cards. The caller sets both axes, so cards can share them. */
export function CompareChart({ data, xDomain, xTicks, fmtX, yTicks }: { data: ComparePoint[]; xDomain: [number, number]; xTicks?: number[]; fmtX(x: number): string; yTicks: number[] }) {
  const { t, lang } = usePrefs()
  return (
    <div className="h-52">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -4 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="x" type="number" {...axis} domain={xDomain} ticks={xTicks} tickCount={7} allowDecimals={false} tickFormatter={fmtX} minTickGap={16} tickMargin={6} />
          <YAxis {...axis} domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} interval={0} tickFormatter={(v) => fmtR(v)} width={52} />
          <ReferenceLine y={0} stroke="var(--line-strong)" />
          <Tooltip
            cursor={{ stroke: 'var(--line-strong)', strokeWidth: 1 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as ComparePoint | undefined
              if (!active || !p || p.i === 0) return null
              return (
                <TipBox>
                  <div className="mb-1 font-sans text-fg">
                    {t('chart.trade')} #{p.n} <span className="text-muted">· {fmtDate(p.date, lang, true)}</span>
                  </div>
                  <TipRow k="R" v={fmtR(p.r)} className={p.r > 0 ? 'text-pos' : p.r < 0 ? 'text-neg' : ''} />
                  <TipRow k={t('cmp.result')} v={fmtR(p.equity)} />
                  <TipRow k={t('chart.drawdown')} v={fmtR(p.drawdown)} />
                </TipBox>
              )
            }}
          />
          <Area
            type="linear"
            dataKey="equity"
            stroke="var(--chart-line)"
            strokeWidth={2}
            fill="var(--chart-fill)"
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2, fill: 'var(--chart-line)' }}
            isAnimationActive={!prefersReducedMotion()}
            animationDuration={600}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
