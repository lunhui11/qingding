import { memo } from 'react'
import { Bell, ChevronDown, ChevronUp, EyeOff, GripVertical, Trash2 } from 'lucide-react'
import type { AppState, DetailData, Quote, WatchGroup, WatchItem } from '../types'
import { calculatePositionProfit, directionClass, displayMarket, fmtMoney, fmtPrice, secid } from '../utils'
import Sparkline from './Sparkline'
import Candlestick from './Candlestick'
import IntradayChart from './IntradayChart'
import PositionCard from './PositionCard'

const volumeFormat = new Intl.NumberFormat('zh-CN')
const moneyFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dateFormat = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
const exactMoney = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '-' : ''}${moneyFormat.format(Math.abs(value))}`

const dataTime = (time?: string) =>
  time && Number.isFinite(Date.parse(time))
    ? dateFormat.format(new Date(time))
    : '暂无'

export interface StockCardProps {
  item: WatchItem
  quote?: Quote
  detail?: DetailData
  failed: boolean
  open: boolean
  focused: boolean
  draggable: boolean
  dragOver: boolean
  settings: AppState['settings']
  watchGroups: WatchGroup[]
  onToggle(item: WatchItem): void
  onMoveGroup(id: string, groupId: string | undefined): void
  onSavePosition(id: string, position: Pick<WatchItem, 'costPrice' | 'holdingLots' | 'lotSize'>): void
  onOpenAlert(id: string): void
  onHide(id: string): void
  onDelete(id: string): void
  onDragStart?(id: string): void
  onDragOver?(id: string): void
  onDrop?(targetId: string): void
  onDragEnd?(): void
}

function StockCard({
  item,
  quote: q,
  detail,
  failed,
  open,
  focused,
  draggable,
  dragOver,
  settings,
  watchGroups,
  onToggle,
  onMoveGroup,
  onSavePosition,
  onOpenAlert,
  onHide,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: StockCardProps) {
  const id = secid(item)
  const change = q?.changePercent ?? null
  const activity = detail?.institutionActivity
  const quant = detail?.quantActivity
  const book = detail?.book ?? q
  const profit = calculatePositionProfit(q?.price ?? null, item.costPrice, item.holdingLots, item.lotSize ?? 100, settings)
  const flowAccelerating = detail?.flow5m != null && detail.flow10m != null && Math.sign(detail.flow5m) === Math.sign(detail.flow10m) && Math.abs(detail.flow5m) >= 1_000_000 && Math.abs(detail.flow5m) >= Math.abs(detail.flow10m) * 0.65
  const average = detail?.averagePrice.at(-1)?.value
  const averageBreak = q?.price != null && average != null && (q.volumeRatio ?? 0) >= 1.5
  const nearCost = q?.price != null && item.costPrice != null && Math.abs(q.price - item.costPrice) / item.costPrice <= 0.005

  const unit = item.market === 'HK' ? '股' : '手'
  const asks = book?.asks?.length ? [...book.asks].reverse() : null
  const bids = book?.bids?.length ? book.bids : null
  const hasFiveLevel = (asks && asks.length > 1) || (bids && bids.length > 1)

  const trendDir = change == null || change === 0 ? 'neutral' : change > 0 ? 'rise' : 'fall'

  return (
    <article
      data-stock-id={id}
      draggable={draggable}
      onDragStart={() => onDragStart?.(id)}
      onDragOver={e => { if (draggable) { e.preventDefault(); onDragOver?.(id) } }}
      onDrop={e => { if (draggable) { e.preventDefault(); onDrop?.(id) } }}
      onDragEnd={() => onDragEnd?.()}
      className={`stock-card is-${trendDir} ${open ? 'expanded' : ''} ${focused ? 'keyboard-focus' : ''} ${dragOver ? 'drag-over' : ''}`}
    >
      <button className="stock-main" onClick={() => onToggle(item)}>
        {draggable && <span className="drag-handle" title="拖拽排序" onClick={e => e.stopPropagation()}><GripVertical size={13} /></span>}
        <div className="identity">
          <div>
            <span className="market-badge">{displayMarket(item.market)}</span>
            <b>{q?.name || item.name}</b>
            {profit && (
              <span className={`quick-profit ${directionClass(profit.amount, settings)}`}>
                {exactMoney(profit.amount)}元 · {profit.percent > 0 ? '+' : ''}{profit.percent.toFixed(2)}%
              </span>
            )}
          </div>
          {q && (q.status !== 'live' || (q.fundsUpdatedAt && q.fundsUpdatedAt !== q.updatedAt)) &&
            <div className="quote-warning">{q.price == null ? '行情不可用' : q.status !== 'live' ? '延迟/备用 ' + dataTime(q.updatedAt) : '资金已过期 ' + dataTime(q.fundsUpdatedAt)}</div>}
          <small>{item.code}</small>
          <div className={`capital ${directionClass(q?.mainNetInflow ?? null, settings)}`}>
            <span>主力净流入</span>{fmtMoney(q?.mainNetInflow ?? null)}
          </div>
          <div className="signal-chips">
            {activity?.score != null && activity.score >= 50 && (
              <i className={`signal-chip institution ${directionClass(activity.direction === 'inflow' ? 1 : activity.direction === 'outflow' ? -1 : 0, settings)}`}>
                机构活跃估算 {activity.score}
              </i>
            )}
            {flowAccelerating && <i className={`signal-chip ${directionClass(detail!.flow5m, settings)}`}>5分钟资金加速</i>}
            {averageBreak && <i className={`signal-chip ${directionClass(q!.price! - average!, settings)}`}>{q!.price! >= average! ? '放量站上均价' : '放量跌破均价'}</i>}
            {nearCost && <i className="signal-chip hot">临近成本线</i>}
            {(q?.volumeRatio ?? 0) >= 2 && <i className="signal-chip hot">量比放大</i>}
          </div>
          <div className="compact-metrics">
            <span>5m <b className={directionClass(detail?.flow5m ?? null, settings)}>{fmtMoney(detail?.flow5m ?? null)}</b></span>
            <span>主力 <b className={directionClass(q?.mainNetInflow ?? null, settings)}>{fmtMoney(q?.mainNetInflow ?? null)}</b></span>
          </div>
        </div>
        <div className="quote">
          <b>{fmtPrice(q?.price ?? null)}</b>
          <span className={`change-pill ${directionClass(change, settings)}`}>{change == null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}</span>
        </div>
        {open ? <ChevronUp className="chevron" size={14} /> : <ChevronDown className="chevron" size={14} />}
      </button>
      {open && (
        <div className="detail">
          {failed && <p className="quote-warning">详情获取失败，等待重试{detail ? ' · 保留上次数据' : ''}</p>}
          <label className="stock-group-picker detail-group-picker">
            所属分组
            <select
              aria-label={`${item.name}所属分组`}
              value={item.groupId ?? ''}
              onChange={event => onMoveGroup(id, event.target.value || undefined)}
            >
              <option value="">未分组</option>
              {watchGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          <div className="top-book">
            <div className="ask-row">
              <span>卖一</span>
              <b>{fmtPrice(book?.ask1Price ?? null)}</b>
              <em>{book?.ask1Volume == null ? '—' : `${volumeFormat.format(book.ask1Volume)} ${unit}`}</em>
            </div>
            <div className="bid-row">
              <span>买一</span>
              <b>{fmtPrice(book?.bid1Price ?? null)}</b>
              <em>{book?.bid1Volume == null ? '—' : `${volumeFormat.format(book.bid1Volume)} ${unit}`}</em>
            </div>
          </div>
          {hasFiveLevel && (
            <details className="five-level-book">
              <summary>展开五档盘口</summary>
              <div className="book-levels">
                <div className="book-side">
                  {(asks ?? []).map((level, idx) => (
                    <div className="ask-row" key={`ask-${idx}`}>
                      <span>卖{(asks?.length ?? 0) - idx}</span>
                      <b>{fmtPrice(level.price)}</b>
                      <em>{volumeFormat.format(level.volume)} {unit}</em>
                    </div>
                  ))}
                </div>
                <div className="book-side">
                  {(bids ?? []).map((level, idx) => (
                    <div className="bid-row" key={`bid-${idx}`}>
                      <span>买{idx + 1}</span>
                      <b>{fmtPrice(level.price)}</b>
                      <em>{volumeFormat.format(level.volume)} {unit}</em>
                    </div>
                  ))}
                </div>
              </div>
            </details>
          )}
          <p className="flow-method-note">
            盘口时间：{dataTime(book?.updatedAt)} · 资金时间：{dataTime(q?.fundsUpdatedAt ?? (q?.mainNetInflow != null ? q.updatedAt : undefined))}
            {q?.status !== 'live' || (q?.fundsUpdatedAt && q.fundsUpdatedAt !== q.updatedAt) ? ' · 数据延迟/保留最后有效值' : ''}
          </p>
          <div className="institution-activity">
            <header>
              <div><span>机构活跃度估算</span><small>近期逐笔大额成交</small></div>
              <b className={directionClass(activity?.direction === 'inflow' ? 1 : activity?.direction === 'outflow' ? -1 : 0, settings)}>
                {activity?.score ?? '—'}<em>{activity?.level ?? '扫描中'}</em>
              </b>
            </header>
            <div className="activity-track"><i style={{ width: `${activity?.score ?? 0}%` }} /></div>
            <div className="activity-metrics">
              <span>大额成交占比 <b>{activity ? `${(activity.largeTradeRatio * 100).toFixed(1)}%` : '—'}</b></span>
              <span>大额成交 <b>{activity?.largeTradeCount ?? '—'} 笔</b></span>
              <span>净方向 <b className={directionClass(activity?.netAmount ?? null, settings)}>{activity ? fmtMoney(activity.netAmount) : '—'}</b></span>
              <span>样本充足度 <b>{activity?.confidence ?? 0}%</b></span>
            </div>
            <p>以 ≥ {fmtMoney(settings.largeOrderThreshold).replace('+', '')} 的主动成交占比、出现频率和分钟连续性评分；仅为软件估算，不代表已识别真实机构。</p>
          </div>
          <div className="fund-radar">
            <header><div><span>资金动向雷达</span><small>公开资金与成交特征分开看</small></div></header>
            <div className="fund-radar-row"><span>公开主力</span><b className={directionClass(q?.mainNetInflow ?? null, settings)}>{fmtMoney(q?.mainNetInflow ?? null)}</b><em>{q?.mainNetRatio == null ? '占比暂无' : `成交占比 ${q.mainNetRatio.toFixed(2)}%`}</em></div>
            <div className="fund-radar-row"><span>机构活跃估算</span><b className={directionClass(activity?.direction === 'inflow' ? 1 : activity?.direction === 'outflow' ? -1 : 0, settings)}>{activity?.score ?? '—'} 分</b><em>{activity?.direction === 'inflow' ? '偏流入' : activity?.direction === 'outflow' ? '偏流出' : activity ? '方向均衡' : '样本不足'} · 样本充足度 {activity?.confidence ?? 0}%</em></div>
            <div className="fund-radar-row"><span>量化交易特征</span><b className={directionClass(quant?.direction === 'inflow' ? 1 : quant?.direction === 'outflow' ? -1 : 0, settings)}>{quant?.score ?? '—'} 分</b><em>{quant?.direction === 'inflow' ? '买方偏强' : quant?.direction === 'outflow' ? '卖方偏强' : quant ? '双向均衡' : '样本不足'} · 样本充足度 {quant?.confidence ?? 0}%</em></div>
            <details><summary>查看量化特征依据</summary><p>频率 {quant?.tradesPerMinute.toFixed(1) ?? '—'} 笔/分 · 间隔规律 {(quant ? quant.regularity * 100 : 0).toFixed(0)}% · 买卖交替 {(quant ? quant.alternationRatio * 100 : 0).toFixed(0)}% · 小单占比 {(quant ? quant.smallTradeRatio * 100 : 0).toFixed(0)}%</p><small>只能识别类似程序化成交的行为特征，不能确认交易者身份或资金归属。</small></details>
          </div>
          <div className="chart-block intraday-block">
            <header><span>最近交易日分时成交</span><span>{detail?.intraday.at(-1)?.time ?? (failed || detail ? '暂无数据' : '加载中')}</span></header>
            <IntradayChart points={detail?.intraday ?? []} previousClose={q?.previousClose ?? null} market={item.market} />
          </div>
          <div className="metric-grid">
            <div><span>成交额</span><b>{fmtMoney(q?.amount ?? null).replace('+', '')}</b></div>
            <div><span>量比</span><b>{q?.volumeRatio == null ? '—' : q.volumeRatio.toFixed(2)}</b></div>
            <div><span>流通换手率（估算）</span><b>{q?.actualTurnoverRate == null ? '—' : `${q.actualTurnoverRate.toFixed(2)}%`}</b></div>
          </div>
          <details className="trade-tape">
            <summary><span>逐笔成交详情</span><small>{detail?.trades.length ? `最近 ${Math.min(40, detail.trades.length)} 笔` : failed || detail ? '暂无数据' : '正在加载'}</small></summary>
            <div className="trade-head"><span>时间</span><span>价格</span><span>成交量</span><span>方向</span></div>
            <div className="trade-rows">
              {detail?.trades.length
                ? detail.trades.slice(-40).reverse().map((trade, index) => (
                  <div key={`${trade.time}-${trade.price}-${index}`} className={trade.side === 2 ? directionClass(1, settings) : trade.side === 1 ? directionClass(-1, settings) : 'neutral'}>
                    <span>{trade.time.slice(-8)}</span>
                    <b>{fmtPrice(trade.price)}</b>
                    <span>{volumeFormat.format(trade.volume)} {unit}</span>
                    <em>{trade.side === 2 ? '主动买' : trade.side === 1 ? '主动卖' : '中性盘'}</em>
                  </div>
                ))
                : <p>等待逐笔成交数据</p>}
            </div>
          </details>
          <div className="flow-window-grid">
            <div><span>当日成交均价</span><b className="average-value">{fmtPrice(detail?.averagePrice.at(-1)?.value ?? null)}</b><small>累计成交计算</small></div>
            <div><span>近 5 分钟主力</span><b className={directionClass(detail?.flow5m ?? null, settings)}>{fmtMoney(detail?.flow5m ?? null)}</b><small>{detail ? `${detail.flow5mTradeCount} 笔主动大单` : '计算中'}</small></div>
            <div><span>近 10 分钟主力</span><b className={directionClass(detail?.flow10m ?? null, settings)}>{fmtMoney(detail?.flow10m ?? null)}</b><small>{detail ? `${detail.flow10mTradeCount} 笔主动大单` : '计算中'}</small></div>
          </div>
          <p className="flow-method-note">
            软件按最近逐笔成交自行计算：单笔成交额 ≥ {fmtMoney(settings.largeOrderThreshold).replace('+', '')}，主动买入为正、主动卖出为负；当前样本覆盖约 {detail?.flowCoverageMinutes.toFixed(1) ?? '—'} 分钟，以末笔成交 {detail?.tradeDate ?? ''} {detail?.trades.at(-1)?.time ?? '暂无'} 为窗口终点。仅统计已获取样本，不代表完整市场主力流量。获取时间：{dataTime(detail?.tradesUpdatedAt ?? (detail?.trades.length ? detail.updatedAt : undefined))}。
          </p>
          <div className="chart-block">
            <header><span>30 日 K 线</span><span>{detail?.klines.at(-1)?.date ?? (failed || detail ? '暂无数据' : '加载中')}</span></header>
            <Candlestick points={detail?.klines ?? []} costPrice={item.costPrice} />
          </div>
          <PositionCard item={item} price={q?.price ?? null} settings={settings} onSave={position => onSavePosition(id, position)} />
          <div className="chart-block">
            <header><span>近 20 日主力资金</span><span>{item.market === 'HK' ? '趋势暂无数据' : fmtMoney(q?.mainNetInflow ?? null)}</span></header>
            <Sparkline points={detail?.capital ?? []} positive={(q?.mainNetInflow ?? 0) >= 0} />
          </div>
          <div className="breakdown">
            <span>超大单 <b className={directionClass(q?.superLargeNet ?? null, settings)}>{fmtMoney(q?.superLargeNet ?? null)}</b></span>
            <span>大单 <b className={directionClass(q?.largeNet ?? null, settings)}>{fmtMoney(q?.largeNet ?? null)}</b></span>
          </div>
          <div className="detail-actions">
            <button onClick={() => onOpenAlert(id)}><Bell size={14} />提醒</button>
            <button onClick={() => onHide(id)}><EyeOff size={14} />隐藏</button>
            <button className="danger" onClick={() => onDelete(id)}><Trash2 size={14} />删除</button>
          </div>
        </div>
      )}
    </article>
  )
}

export default memo(StockCard)
