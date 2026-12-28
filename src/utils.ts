import type { Market, PriceAlert, Quote, Settings, WatchItem } from './types'

export const secid = (v: Pick<WatchItem, 'market' | 'code'>) => `${v.market}.${v.code}`
export const fmtPrice = (value: number | null) => value == null ? '—' : value < 10 ? value.toFixed(3) : value.toFixed(2)
export const fmtMoney = (value: number | null) => {
  if (value == null) return '暂无数据'
  const abs = Math.abs(value)
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2)}亿`
  if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(0)}万`
  return `${sign}${abs.toFixed(0)}`
}
export const directionClass = (value: number | null, _settings: Settings) => {
  if (!value) return 'neutral'
  return value > 0 ? 'rise' : 'fall'
}

const CN_HOLIDAYS_2026 = new Set([
  '2026-01-01', '2026-01-02',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
  '2026-04-06',
  '2026-05-01', '2026-05-04', '2026-05-05',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07'
])

const tradingClock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
export const isTradingTime = (date = new Date(), markets?: readonly Market[]) => {
  const parts = tradingClock.formatToParts(date)
  const value = (type: string) => parts.find(part => part.type === type)?.value
  if (['Sat', 'Sun'].includes(value('weekday') ?? '')) return false
  const dateKey = `${value('year')}-${value('month')}-${value('day')}`
  const minutes = Number(value('hour')) * 60 + Number(value('minute'))
  const hasHK = !markets?.length || markets.includes('HK')
  const hasCN = !markets?.length || markets.includes('SH') || markets.includes('SZ') || markets.includes('BJ')
  const cnOpen = hasCN && !CN_HOLIDAYS_2026.has(dateKey) && ((minutes >= 570 && minutes < 690) || (minutes >= 780 && minutes < 900))
  const hkOpen = hasHK && ((minutes >= 570 && minutes < 720) || (minutes >= 780 && minutes < 960))
  return cnOpen || hkOpen
}

export const alertTriggered = (alert: PriceAlert, quote: Quote) => {
  const value = alert.metric.startsWith('price') ? quote.price : quote.changePercent
  if (value == null) return false
  return alert.metric.endsWith('Above') ? value >= alert.threshold : value <= alert.threshold
}

export const displayMarket = (market: Market) => market === 'HK' ? '港' : market === 'SH' ? '沪' : market === 'BJ' ? '北' : '深'

export interface TradingFees { commissionRate: number; minimumCommission: number; stampDutyRate: number }
export interface PositionProfit { pointChange: number; percent: number; amount: number; grossAmount: number; fees: number; shares: number }
export const calculatePositionProfit = (price: number | null, costPrice?: number, holdingLots?: number, lotSize = 100, fees?: TradingFees): PositionProfit | null => {
  if (price == null || !Number.isFinite(price) || price < 0 || costPrice == null || !Number.isFinite(costPrice) || costPrice <= 0 || holdingLots == null || !Number.isFinite(holdingLots) || holdingLots < 0 || !Number.isFinite(lotSize) || lotSize <= 0) return null
  const pointChange = price - costPrice
  const shares = holdingLots * lotSize
  const buyValue = costPrice * shares
  const sellValue = price * shares
  const safeFee = (value: number | undefined) => value != null && Number.isFinite(value) ? Math.max(0, value) : 0
  const rate = safeFee(fees?.commissionRate) / 10_000
  const minimum = safeFee(fees?.minimumCommission)
  const buyCommission = shares ? Math.max(buyValue * rate, minimum) : 0
  const sellCommission = shares ? Math.max(sellValue * rate, minimum) : 0
  const stampDuty = sellValue * safeFee(fees?.stampDutyRate) / 100
  const grossAmount = pointChange * shares
  const totalFees = buyCommission + sellCommission + stampDuty
  const amount = grossAmount - totalFees
  return { pointChange, percent: buyValue + buyCommission ? amount / (buyValue + buyCommission) * 100 : 0, amount, grossAmount, fees: totalFees, shares }
}

export interface CurrencyPortfolioSummary {
  count: number
  marketValue: number
  costValue: number
  totalProfit: number
  totalProfitPercent: number
  dayProfit: number
}

export interface PortfolioSummary extends CurrencyPortfolioSummary {
  currency: 'CNY' | 'HKD' | 'MIXED'
  byCurrency: Partial<Record<'CNY' | 'HKD', CurrencyPortfolioSummary>>
}

export const calculatePortfolioSummary = (
  items: WatchItem[],
  quotes: Record<string, Quote>,
  fees?: TradingFees
): PortfolioSummary | null => {
  const buckets: Record<'CNY' | 'HKD', CurrencyPortfolioSummary> = {
    CNY: { count: 0, marketValue: 0, costValue: 0, totalProfit: 0, totalProfitPercent: 0, dayProfit: 0 },
    HKD: { count: 0, marketValue: 0, costValue: 0, totalProfit: 0, totalProfitPercent: 0, dayProfit: 0 }
  }
  for (const item of items) {
    if (item.hidden || item.costPrice == null || !(item.holdingLots && item.holdingLots > 0)) continue
    const quote = quotes[secid(item)]
    if (!quote || quote.price == null) continue
    const lotSize = item.lotSize ?? 100
    const profit = calculatePositionProfit(quote.price, item.costPrice, item.holdingLots, lotSize, fees)
    if (!profit) continue
    const bucket = item.market === 'HK' ? buckets.HKD : buckets.CNY
    bucket.count += 1
    bucket.marketValue += quote.price * profit.shares
    bucket.costValue += item.costPrice * profit.shares
    bucket.totalProfit += profit.amount
    if (quote.change != null) {
      bucket.dayProfit += quote.change * profit.shares
    } else if (quote.previousClose != null) {
      bucket.dayProfit += (quote.price - quote.previousClose) * profit.shares
    }
  }
  const byCurrency: Partial<Record<'CNY' | 'HKD', CurrencyPortfolioSummary>> = {}
  for (const code of ['CNY', 'HKD'] as const) {
    if (buckets[code].count > 0) {
      buckets[code].totalProfitPercent = buckets[code].costValue > 0 ? (buckets[code].totalProfit / buckets[code].costValue) * 100 : 0
      byCurrency[code] = buckets[code]
    }
  }
  const active = Object.keys(byCurrency) as ('CNY' | 'HKD')[]
  if (!active.length) return null
  const currency: PortfolioSummary['currency'] = active.length === 1 ? active[0] : 'MIXED'
  const count = buckets.CNY.count + buckets.HKD.count
  const marketValue = buckets.CNY.marketValue + buckets.HKD.marketValue
  const costValue = buckets.CNY.costValue + buckets.HKD.costValue
  const totalProfit = buckets.CNY.totalProfit + buckets.HKD.totalProfit
  const dayProfit = buckets.CNY.dayProfit + buckets.HKD.dayProfit
  return {
    count,
    marketValue,
    costValue,
    totalProfit,
    totalProfitPercent: costValue > 0 ? (totalProfit / costValue) * 100 : 0,
    dayProfit,
    currency,
    byCurrency
  }
}
