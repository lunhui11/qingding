import { describe, expect, it } from 'vitest'
import { alertTriggered, calculatePortfolioSummary, calculatePositionProfit, fmtMoney, isTradingTime, secid } from './utils'
import type { PriceAlert, Quote } from './types'

const quote: Quote = { market: 'SH', code: '600519', name: '测试', price: 1500, previousClose: 1490, change: 10, changePercent: .67, mainNetInflow: null, mainNetRatio: null, superLargeNet: null, largeNet: null, amount: 1e9, volumeRatio: 1.5, actualTurnoverRate: 2.1, bid1Price: 1499.99, bid1Volume: 20, ask1Price: 1500.01, ask1Volume: 30, updatedAt: '', status: 'live' }
const alert = (metric: PriceAlert['metric'], threshold: number): PriceAlert => ({ id: 'a', secid: 'SH.600519', metric, threshold, enabled: true })

describe('format and identifiers', () => {
  it('formats capital with sign and units', () => { expect(fmtMoney(123_450_000)).toBe('+1.23亿'); expect(fmtMoney(-350_000)).toBe('-35万'); expect(fmtMoney(null)).toBe('暂无数据') })
  it('builds stable ids', () => expect(secid(quote)).toBe('SH.600519'))
})
describe('alerts', () => {
  it('handles price and percentage thresholds', () => { expect(alertTriggered(alert('priceAbove', 1499), quote)).toBe(true); expect(alertTriggered(alert('priceBelow', 1400), quote)).toBe(false); expect(alertTriggered(alert('changeAbove', .5), quote)).toBe(true) })
})

describe('trading sessions', () => {
  it('recognizes CN/HK common trading windows and weekends', () => {
    expect(isTradingTime(new Date('2026-09-07T10:00:00+08:00'))).toBe(true)
    expect(isTradingTime(new Date('2026-09-07T12:30:00+08:00'))).toBe(false)
    expect(isTradingTime(new Date('2026-09-06T10:00:00+08:00'))).toBe(false)
  })
  it('distinguishes A-share vs HK hours and CN holidays when markets are specified', () => {
    expect(isTradingTime(new Date('2026-09-07T11:45:00+08:00'), ['SH'])).toBe(false)
    expect(isTradingTime(new Date('2026-09-07T11:45:00+08:00'), ['HK'])).toBe(true)
    expect(isTradingTime(new Date('2026-09-07T15:30:00+08:00'), ['SZ'])).toBe(false)
    expect(isTradingTime(new Date('2026-09-07T15:30:00+08:00'), ['HK'])).toBe(true)
    expect(isTradingTime(new Date('2026-10-01T10:00:00+08:00'), ['SH'])).toBe(false)
  })
})
describe('position profit', () => {
  it('calculates points, percentage and amount by lots', () => {
    expect(calculatePositionProfit(12, 10, 5, 100)).toEqual({ pointChange: 2, percent: 20, amount: 1000, grossAmount: 1000, fees: 0, shares: 500 })
    expect(calculatePositionProfit(9, 10, 2, 100)?.amount).toBe(-200)
    expect(calculatePositionProfit(null, 10, 2, 100)).toBeNull()
  })
  it('deducts both commissions and sell-side stamp duty', () => {
    const result = calculatePositionProfit(12, 10, 5, 100, { commissionRate: 2.5, minimumCommission: 5, stampDutyRate: 0.05 })!
    expect(result.grossAmount).toBe(1000)
    expect(result.fees).toBe(13)
    expect(result.amount).toBe(987)
  })
  it('uses Shanghai dates and hours for UTC inputs across day boundaries', () => {
    expect(isTradingTime(new Date('2026-09-07T02:00:00Z'))).toBe(true)
    expect(isTradingTime(new Date('2026-09-07T04:30:00Z'))).toBe(false)
    expect(isTradingTime(new Date('2026-09-04T17:00:00Z'))).toBe(false)
  })
  it('rejects nonfinite position inputs and does not charge an empty position', () => {
    expect(calculatePositionProfit(12, 10, Infinity)).toBeNull()
    expect(calculatePositionProfit(12, NaN, 2)).toBeNull()
    expect(calculatePositionProfit(12, 10, 0, 100, { commissionRate: 2.5, minimumCommission: 5, stampDutyRate: .05 })?.fees).toBe(0)
  })
  it('aggregates portfolio summary across visible holdings and separates CNY/HKD', () => {
    const items = [
      { market: 'SH' as const, code: '600519', name: '茅台', costPrice: 1400, holdingLots: 1, lotSize: 100 },
      { market: 'SZ' as const, code: '000001', name: '平安', costPrice: 10, holdingLots: 0, lotSize: 100 }
    ]
    const summary = calculatePortfolioSummary(items, { 'SH.600519': quote })
    expect(summary).toMatchObject({ count: 1, currency: 'CNY', marketValue: 150000, costValue: 140000, totalProfit: 10000, dayProfit: 1000 })

    const hkQuote: Quote = { ...quote, market: 'HK', code: '00700', name: '腾讯', price: 400, previousClose: 395, change: 5 }
    const mixed = calculatePortfolioSummary(
      [...items, { market: 'HK', code: '00700', name: '腾讯', costPrice: 380, holdingLots: 2, lotSize: 100 }],
      { 'SH.600519': quote, 'HK.00700': hkQuote }
    )
    expect(mixed?.currency).toBe('MIXED')
    expect(mixed?.byCurrency.CNY).toMatchObject({ count: 1, marketValue: 150000, totalProfit: 10000 })
    expect(mixed?.byCurrency.HKD).toMatchObject({ count: 1, marketValue: 80000, totalProfit: 4000, dayProfit: 1000 })
  })
})
