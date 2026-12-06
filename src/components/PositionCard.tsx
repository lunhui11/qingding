import { useEffect, useState } from 'react'
import type { AppState, WatchItem } from '../types'
import { calculatePositionProfit, directionClass, fmtPrice } from '../utils'

const exactMoney = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '-' : ''}${new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value))}`

export default function PositionCard({
  item,
  price,
  settings,
  onSave
}: {
  item: WatchItem
  price: number | null
  settings: AppState['settings']
  onSave(value: Pick<WatchItem, 'costPrice' | 'holdingLots' | 'lotSize'>): void
}) {
  const defaultLotSize = 100
  const [cost, setCost] = useState(item.costPrice?.toString() ?? '')
  const [lots, setLots] = useState(item.holdingLots?.toString() ?? '')
  const [lotSize, setLotSize] = useState((item.lotSize ?? defaultLotSize).toString())

  useEffect(() => {
    setCost(item.costPrice?.toString() ?? '')
    setLots(item.holdingLots?.toString() ?? '')
    setLotSize((item.lotSize ?? defaultLotSize).toString())
  }, [item.costPrice, item.holdingLots, item.lotSize])

  const profit = calculatePositionProfit(price, item.costPrice, item.holdingLots, item.lotSize ?? defaultLotSize, settings)
  const currency = item.market === 'HK' ? '港元' : '元'

  const persist = () => {
    const costPrice = Number(cost)
    const holdingLots = Number(lots)
    const size = Number(lotSize)
    if (!Number.isFinite(costPrice) || costPrice <= 0 || !Number.isFinite(holdingLots) || holdingLots < 0 || !Number.isFinite(size) || size <= 0) return
    onSave({ costPrice, holdingLots, lotSize: item.market === 'HK' ? size : 100 })
  }

  const clear = () => {
    setCost('')
    setLots('')
    setLotSize(defaultLotSize.toString())
    onSave({ costPrice: undefined, holdingLots: undefined, lotSize: undefined })
  }

  return (
    <section className="position-card">
      <header>
        <span>我的持仓 · 仅保存在本机</span>
        {item.costPrice != null && <button onClick={clear}>清除</button>}
      </header>
      <div className="position-form">
        <label>成本价<input type="number" min="0" step="0.001" value={cost} onChange={e => setCost(e.target.value)} placeholder="例如 32.50" /></label>
        <label>持仓手数<input type="number" min="0" step="1" value={lots} onChange={e => setLots(e.target.value)} placeholder="例如 10" /></label>
        {item.market === 'HK' && (
          <label>每手股数<input type="number" min="1" step="1" value={lotSize} onChange={e => setLotSize(e.target.value)} placeholder="100" /></label>
        )}
        <button onClick={persist}>保存持仓</button>
      </div>
      {profit && (
        <>
          <div className="position-profit">
            <div><span>净浮动盈亏</span><b className={directionClass(profit.amount, settings)}>{exactMoney(profit.amount)} {currency}</b></div>
            <div><span>距成本线</span><b className={directionClass(profit.pointChange, settings)}>{profit.pointChange > 0 ? '+' : ''}{fmtPrice(profit.pointChange)} 点</b></div>
            <div><span>收益率</span><b className={directionClass(profit.percent, settings)}>{profit.percent > 0 ? '+' : ''}{profit.percent.toFixed(2)}%</b></div>
          </div>
          <p className="position-note">{item.holdingLots} 手 · {profit.shares.toLocaleString('zh-CN')} 股 · 预估费用 {exactMoney(profit.fees).replace('+', '')} {currency}（按一次买入、当前一次卖出；港股每手股数及费率请按实际填写）</p>
        </>
      )}
    </section>
  )
}
