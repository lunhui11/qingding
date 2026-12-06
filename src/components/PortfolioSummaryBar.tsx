import { memo } from 'react'
import type { CurrencyPortfolioSummary, PortfolioSummary } from '../utils'
import { directionClass, fmtMoney } from '../utils'
import type { Settings } from '../types'

const exactMoney = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '-' : ''}${new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value))}`

function SummaryRow({ label, data, settings }: { label: string; data: CurrencyPortfolioSummary; settings: Settings }) {
  return (
    <div className="portfolio-row">
      <div className="portfolio-metric">
        <span>{label} ({data.count})</span>
        <b>{fmtMoney(data.marketValue).replace('+', '')}</b>
      </div>
      <div className="portfolio-metric">
        <span>当日估算</span>
        <b className={directionClass(data.dayProfit, settings)}>{exactMoney(data.dayProfit)}</b>
      </div>
      <div className="portfolio-metric">
        <span>累计净盈亏</span>
        <b className={directionClass(data.totalProfit, settings)}>
          {exactMoney(data.totalProfit)}
          <em>{data.totalProfitPercent > 0 ? '+' : ''}{data.totalProfitPercent.toFixed(2)}%</em>
        </b>
      </div>
    </div>
  )
}

function PortfolioSummaryBar({ summary, settings }: { summary: PortfolioSummary; settings: Settings }) {
  if (summary.currency === 'MIXED') {
    return (
      <section className="portfolio-summary multi" aria-label="持仓总览">
        {summary.byCurrency.CNY && <SummaryRow label="A股市值(元)" data={summary.byCurrency.CNY} settings={settings} />}
        {summary.byCurrency.HKD && <SummaryRow label="港股市值(港元)" data={summary.byCurrency.HKD} settings={settings} />}
      </section>
    )
  }
  const unitLabel = summary.currency === 'HKD' ? '持仓市值(港元)' : '持仓市值(元)'
  return (
    <section className="portfolio-summary" aria-label="持仓总览">
      <SummaryRow label={unitLabel} data={summary} settings={settings} />
    </section>
  )
}

export default memo(PortfolioSummaryBar)
