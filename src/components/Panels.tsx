import { BoardResults } from './Boards'
import { addWatch } from '../boards'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react'
import type { AppState, HotRankItem, PriceAlert, SearchResult, SectorRankItem, SectorStockItem, WatchItem } from '../types'
import { directionClass, displayMarket, fmtMoney, fmtPrice, secid } from '../utils'

export function SectorRankPanel({ items, loading: listLoading, state, onRefresh, onSave, onClose }: { items: SectorRankItem[]; loading?: boolean; state: AppState; onRefresh(): void; onSave(patch: Partial<AppState>): void; onClose(): void }) {
  const [selected, setSelected] = useState<SectorRankItem>()
  const [stocks, setStocks] = useState<SectorStockItem[]>([])
  const [loading, setLoading] = useState(false)
  const requestVersion = useRef(0)
  useEffect(() => () => { requestVersion.current++ }, [])

  const openSector = async (sector: SectorRankItem) => {
    const version = ++requestVersion.current
    setSelected(sector)
    setStocks([])
    setLoading(true)
    try {
      const loaded = await window.marketFloat.fetchSectorStocks(sector)
      if (version === requestVersion.current) setStocks(loaded)
    } catch {
      if (version === requestVersion.current) setStocks([])
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  const add = (stock: SectorStockItem) => {
    const id = secid(stock)
    const exists = state.watchlist.some(item => secid(item) === id)
    onSave({
      watchlist: exists
        ? state.watchlist.map(item => secid(item) === id ? { ...item, hidden: false, name: stock.name } : item)
        : [...state.watchlist, { market: stock.market, code: stock.code, name: stock.name }]
    })
  }

  const back = () => {
    requestVersion.current++
    setSelected(undefined)
    setStocks([])
    setLoading(false)
  }

  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <section className="panel hot-panel sector-panel">
        <div className="panel-head">
          <div>
            {selected && <button className="back-button" onClick={back}><ArrowLeft size={14} />返回板块榜</button>}
            <small>{selected ? `${selected.kind === 'industry' ? '行业' : '概念'} · 涨幅排序` : '按主力净流入排序'}</small>
            <h2>{selected ? `${selected.name} · 涨幅前 20` : '热门板块 TOP 10'}</h2>
          </div>
          <div className="panel-head-actions">
            {!selected && <button title="刷新板块榜" disabled={listLoading} onClick={onRefresh}><RefreshCw size={15} /></button>}
            <button title="关闭板块榜" onClick={onClose}><X size={18} /></button>
          </div>
        </div>
        {selected ? (
          <div className="sector-stock-list">
            {loading ? <p>正在获取板块成分股…</p> : stocks.length ? stocks.map((stock, index) => {
              const added = state.watchlist.some(item => secid(item) === secid(stock) && !item.hidden)
              return (
                <div key={secid(stock)}>
                  <strong>{index + 1}</strong>
                  <span>
                    <b>{stock.name}</b>
                    <small>{stock.code}{stock.popularityRank ? ` · 人气 ${stock.popularityRank}` : ''}</small>
                    <em>{stock.leaderLabels.map(label => <i key={label}>{label}</i>)}</em>
                  </span>
                  <span className="sector-quote">
                    <b>{fmtPrice(stock.price)}</b>
                    <small className={directionClass(stock.changePercent, state.settings)}>{stock.changePercent == null ? '—' : `${stock.changePercent > 0 ? '+' : ''}${stock.changePercent.toFixed(2)}%`}</small>
                  </span>
                  <button disabled={added} onClick={() => add(stock)}>{added ? '已自选' : '+ 自选'}</button>
                </div>
              )
            }) : <p>板块成分股暂时不可用</p>}
          </div>
        ) : (
          <div className="sector-list">
            {items.length ? items.map((item, index) => (
              <button className="sector-row" onClick={() => openSector(item)} key={`${item.kind}-${item.code}`}>
                <strong>{index + 1}</strong>
                <span><b>{item.name}</b><small>{item.kind === 'industry' ? '行业' : '概念'} · {item.code}</small></span>
                <em className={directionClass(item.changePercent, state.settings)}>{item.changePercent == null ? '—' : `${item.changePercent > 0 ? '+' : ''}${item.changePercent.toFixed(2)}%`}</em>
                <i className={directionClass(item.mainNetInflow, state.settings)}>{fmtMoney(item.mainNetInflow)}<small>{item.mainNetRatio == null ? '' : `${item.mainNetRatio.toFixed(2)}%`}</small></i>
              </button>
            )) : <p>{listLoading ? '板块加载中…' : '板块获取失败，请点击刷新'}</p>}
          </div>
        )}
        <p className="fineprint">{selected ? '涨幅与资金龙头按当前板块榜数据计算；人气龙头来自公开实时人气榜。龙头标签仅描述当前数据，不代表投资建议。' : '点击板块可查看涨幅前 20 成分股及龙头标记。'}</p>
      </section>
    </div>
  )
}

export function AddStock({ state, initialBoards, targetGroupId, onSave, onClose }: { state: AppState; initialBoards: boolean; targetGroupId?: string; onSave(p: Partial<AppState>): void; onClose(): void }) {
  const [boards, setBoards] = useState(initialBoards)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const requestVersion = useRef(0)

  useEffect(() => () => { clearTimeout(timer.current); requestVersion.current++ }, [])

  const search = (value: string) => {
    const version = ++requestVersion.current
    setFailed(false)
    setQuery(value)
    setResults([])
    clearTimeout(timer.current)
    setLoading(Boolean(value.trim()))
    if (!value.trim()) return
    timer.current = window.setTimeout(async () => {
      try {
        const loaded = await window.marketFloat.searchStocks(value)
        if (version === requestVersion.current) setResults(loaded)
      } catch {
        if (version === requestVersion.current) setFailed(true)
      } finally {
        if (version === requestVersion.current) setLoading(false)
      }
    }, 300)
  }

  const add = (item: SearchResult) => {
    onSave({ watchlist: addWatch(state.watchlist, item, targetGroupId) })
    onClose()
  }

  const hidden = state.watchlist.filter(item => item.hidden)
  const restore = (item: WatchItem) =>
    onSave({ watchlist: state.watchlist.map(value => secid(value) === secid(item) ? { ...value, hidden: false, groupId: targetGroupId ?? value.groupId } : value) })

  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <section className="panel add-panel">
        <div className="panel-head"><h2>添加自选</h2><button onClick={onClose}><X size={18} /></button></div>
        <div className="search-tabs">{['个股', '行业 / 概念板块'].map((label, i) =>
          <button key={label} aria-pressed={boards === Boolean(i)} onClick={() => { search(''); setBoards(Boolean(i)) }}>{label}</button>)}</div>
        <div className="searchbox"><Search size={16} /><input key={String(boards)} autoFocus value={query} onChange={e => boards ? setQuery(e.target.value) : search(e.target.value)} placeholder={boards ? '板块名称或 BK 代码' : '输入名称、600519、HK00700'} /></div>
        {boards ? <div className="results board-results"><BoardResults query={query} boards={state.boards} add={item => {
          onSave({ boards: [...state.boards, item] })
          onClose()
        }}/></div> : <>
        {!query && hidden.length > 0 && (
          <div className="hidden-stocks">
            <header>已隐藏自选</header>
            {hidden.map(item => <button key={secid(item)} onClick={() => restore(item)}><Eye size={13} /><span>{item.name}</span><small>{item.code}</small><b>恢复</b></button>)}
          </div>
        )}
        <div className="results">
          {loading && <p>搜索中…</p>}
          {results.map(v => <button key={secid(v)} onClick={() => add(v)}><span className="market-badge">{displayMarket(v.market)}</span><b>{v.name}</b><small>{v.code}</small><Plus size={16} /></button>)}
          {failed ? <button className="retry" onClick={() => search(query)}>搜索失败，点击重试</button> : query && !loading && !results.length && <p>未找到匹配标的</p>}
        </div>
        <p className="fineprint">支持沪深 6 位代码及港股代码；隐藏的股票可在这里直接恢复。</p></>}
      </section>
    </div>
  )
}

export function HotRankPanel({ items, loading, state, onRefresh, onSave, onClose }: { items: HotRankItem[]; loading?: boolean; state: AppState; onRefresh(): void; onSave(p: Partial<AppState>): void; onClose(): void }) {
  const add = (item: HotRankItem) => {
    const exists = state.watchlist.some(v => secid(v) === secid(item))
    onSave({
      watchlist: exists
        ? state.watchlist.map(v => secid(v) === secid(item) ? { ...v, hidden: false, name: item.name } : v)
        : [...state.watchlist, { market: item.market, code: item.code, name: item.name }]
    })
  }

  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <section className="panel hot-panel">
        <div className="panel-head">
          <div><small>A 股实时人气</small><h2>热度排行榜 TOP 10</h2></div>
          <div className="panel-head-actions">
            <button title="刷新热度榜" disabled={loading} onClick={onRefresh}><RefreshCw size={15} /></button>
            <button onClick={onClose}><X size={18} /></button>
          </div>
        </div>
        <div className="hot-list">
          {items.length ? items.map(item => {
            const added = state.watchlist.some(v => secid(v) === secid(item) && !v.hidden)
            return (
              <div key={secid(item)}>
                <strong>{item.rank}</strong>
                <span><b>{item.name}</b><small>{item.code}</small></span>
                <em className={directionClass(item.changePercent, state.settings)}>{item.changePercent == null ? '—' : `${item.changePercent > 0 ? '+' : ''}${item.changePercent.toFixed(2)}%`}</em>
                <button disabled={added} onClick={() => add(item)}>{added ? '已添加' : '+ 自选'}</button>
              </div>
            )
          }) : <p>{loading ? '热度加载中…' : '热度获取失败，请点击刷新'}</p>}
        </div>
        <p className="fineprint">热度排名来自公开行情源，仅反映关注度，不代表买卖建议。</p>
      </section>
    </div>
  )
}

export function AlertEditor({ stock, alerts, onSave, onClose }: { stock: WatchItem; alerts: PriceAlert[]; onSave(v: PriceAlert[]): void; onClose(): void }) {
  const [metric, setMetric] = useState<PriceAlert['metric']>('priceAbove')
  const [threshold, setThreshold] = useState('')
  const rules = alerts
  const persist = (next: PriceAlert[]) => onSave(next)
  const add = () => {
    const n = Number(threshold)
    if (!Number.isFinite(n) || !threshold) return
    persist([...rules, { id: crypto.randomUUID(), secid: secid(stock), metric, threshold: n, enabled: true }])
    setThreshold('')
  }

  return (
    <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <section className="panel alert-panel">
        <div className="panel-head"><div><small>{stock.code}</small><h2>{stock.name} · 提醒</h2></div><button onClick={onClose}><X size={18} /></button></div>
        <div className="alert-form">
          <select value={metric} onChange={e => setMetric(e.target.value as PriceAlert['metric'])}>
            <option value="priceAbove">价格高于</option>
            <option value="priceBelow">价格低于</option>
            <option value="changeAbove">涨跌幅高于</option>
            <option value="changeBelow">涨跌幅低于</option>
          </select>
          <input type="number" step="0.01" value={threshold} onChange={e => setThreshold(e.target.value)} placeholder="阈值" />
          <button onClick={add}>添加提醒</button>
        </div>
        {rules.length > 0 && (
          <div className="existing-alerts">
            {rules.map(a => (
              <div key={a.id}>
                <input type="checkbox" checked={a.enabled} onChange={e => persist(rules.map(v => v.id === a.id ? { ...v, enabled: e.target.checked } : v))} />
                <span>{a.metric.includes('price') ? '价格' : '涨跌幅'} {a.metric.includes('Above') ? '≥' : '≤'} {a.threshold}{a.metric.includes('change') ? '%' : ''}</span>
                <button onClick={() => persist(rules.filter(v => v.id !== a.id))}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        )}
        <p className="fineprint">条件从未满足变为满足时提醒，5 分钟内不会重复通知。</p>
      </section>
    </div>
  )
}
