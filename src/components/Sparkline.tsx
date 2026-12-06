import { memo, useMemo, useState } from 'react'
import type { TrendPoint } from '../types'
import { fmtMoney } from '../utils'

function Sparkline({ points, positive = true, height = 48 }: { points: TrendPoint[]; positive?: boolean; height?: number }) {
  const [hovered, setHovered] = useState<number | null>(null)

  const geometry = useMemo(() => {
    if (points.length < 2) return null
    const values = points.map(p => p.value)
    const min = Math.min(...values)
    const max = Math.max(...values)
    const range = max - min || 1
    const coords = points.map((p, i) => ({
      x: (i / (points.length - 1)) * 100,
      y: height - 4 - ((p.value - min) / range) * (height - 8)
    }))
    const poly = coords.map(c => `${c.x},${c.y}`).join(' ')
    return { coords, poly }
  }, [points, height])

  if (!geometry) return <div className="spark-empty">等待走势</div>

  const activeIndex = hovered == null ? null : Math.min(hovered, points.length - 1)
  const active = activeIndex == null ? null : points[activeIndex]
  const activeCoord = activeIndex == null ? null : geometry.coords[activeIndex]

  return (
    <div className="spark-wrap">
      {active && (
        <div className="spark-inspector">
          <span>{active.time}</span>
          <b>{fmtMoney(active.value)}</b>
        </div>
      )}
      <svg
        className={`spark ${positive ? 'positive' : 'negative'}`}
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        aria-label="走势"
        onMouseMove={event => {
          const box = event.currentTarget.getBoundingClientRect()
          const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
          setHovered(Math.round(ratio * (points.length - 1)))
        }}
        onMouseLeave={() => setHovered(null)}
      >
        <polyline points={geometry.poly} vectorEffect="non-scaling-stroke" />
        {activeCoord && (
          <line className="spark-crosshair" x1={activeCoord.x} x2={activeCoord.x} y1="0" y2={height} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </div>
  )
}

export default memo(Sparkline)
