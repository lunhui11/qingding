import { memo, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, RefreshCw, X } from 'lucide-react'
import type { AppState, Board, BoardQuote, Directory, Member, Quote, WatchItem } from '../types'
import { directionClass, fmtMoney, fmtPrice, isTradingTime, secid } from '../utils'
import { searchBoards } from '../boards'

export const indices: WatchItem[] = [
  { market: 'SH', code: '000001', name: '上证' },
  { market: 'SZ', code: '399001', name: '深证' }
]
const percent = (n?: number | null) => n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const stamp = (time: number | null) => !time ? '时间未知' : (Math.abs(Date.now() - time) > 120000 ? '已过期 ' : '') + clock.format(time)

export function Indices({ quotes }: { quotes: Record<string, Quote> }) {
  return <div className="indices">{indices.map(item => {
    const q = quotes[secid(item)]
    return <span key={item.code} title={q && stamp(Date.parse(q.updatedAt))}>{item.name}
      <b>{fmtPrice(q?.price ?? null)}</b>
      <strong className={q?.changePercent ? q.changePercent > 0 ? 'rise' : 'fall' : ''}>{percent(q?.changePercent)}</strong>
      {q && q.status !== 'live' && <small>{q.price == null ? '缺失' : '延迟'}</small>}
    </span>
  })}</div>
}

export function BoardResults({ query, boards, add }: { query: string; boards: Board[]; add(item: Board): void }) {
  const [directory, setDirectory] = useState<Directory>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setDirectory(undefined)
    window.marketFloat.boardDirectory().catch(() => ({ items: [], incomplete: true }))
      .then(value => { if (active) setDirectory(value) })
    return () => { active = false }
  }, [retry])
  if (!directory) return <p>正在获取东方财富行业和概念目录…</p>
  const results = searchBoards(directory.items, query)
  const selected = new Set(boards.map(v => v.code))
  return <>
    {directory.incomplete && <button className="retry" onClick={() => setRetry(v => v + 1)}>目录加载不完整，点击重试</button>}
    {!directory.incomplete && !results.length && <p>未找到匹配板块</p>}
    {results.map(item => {
      const added = selected.has(item.code)
      return <button className="board-result" key={item.code} disabled={added} onClick={() => add(item)}>
        <small>{item.kind === 'industry' ? '行业' : '概念'}</small><b>{item.name}</b><small>{item.code}</small>{added ? '已添加' : '＋'}
      </button>
    })}
  </>
}

function usePoll<T>(key: string, load: (key: string) => Promise<T>, interval: number, revision: number) {
  const [result, setResult] = useState<{ key: string; data?: T }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let timer: number
    let stopped = false
    const refresh = async () => {
      if (!key) { setResult(undefined); return }
      const data = await load(key).catch(() => undefined)
      if (stopped) return
      setResult({ key, data })
      timer = window.setTimeout(refresh, isTradingTime(new Date(), ['SH']) ? interval : 180000)
    }
    void refresh()
    return () => { stopped = true; clearTimeout(timer) }
  }, [key, load, interval, attempt, revision])
  return {
    result: result?.key === key ? result : undefined,
    retry: () => { setResult(undefined); setAttempt(n => n + 1) }
  }
}

async function summaries(key: string) {
  const codes = key.split(',')
  const quotes = new Map<string, BoardQuote>()
  for (let i = 0; i < codes.length; i += 100) {
    const batch = await window.marketFloat.boardQuotes(codes.slice(i, i + 100)).catch(() => [])
    for (const q of batch) quotes.set(q.code, q)
  }
  return quotes
}

interface Props {
  state: AppState
  visible: boolean
  revision: number
  onAdd(item: WatchItem, position: boolean): void
  onRemove(code: string): void
  onSearch(): void
}

function Members({ code, state, onAdd, interval, revision }: Pick<Props, 'state' | 'onAdd' | 'revision'> & { code: string; interval: number }) {
  const { result, retry } = usePoll<Member[]>(code, window.marketFloat.boardMembers, interval, revision)
  const watched = useMemo(() => new Set(state.watchlist.filter(v => !v.hidden).map(secid)), [state.watchlist])
  if (!result) return <p>加载成分股…</p>
  if (!result.data?.length) return <button className="retry" onClick={retry}>成分股获取失败 · 重试</button>
  return <div className="board-members">
    <small>{result.data.length} 只 · 现价 / 涨跌幅 ↓ / 主力净流入</small>
    {result.data.map(item => {
      const added = watched.has(secid(item))
      return <div className="member" key={secid(item)}>
        <span title={item.code}><b>{item.name}</b><small>{stamp(item.timestamp)}</small></span>
        <span>{fmtPrice(item.price)} <b className={directionClass(item.changePercent, state.settings)}>{percent(item.changePercent)}</b>
          <small className={directionClass(item.mainNetInflow, state.settings)}>{fmtMoney(item.mainNetInflow)}</small>
        </span>
        <button disabled={added} onClick={() => onAdd(item, false)}>{added ? '已选' : '+自选'}</button>
        <button onClick={() => onAdd(item, true)}>持仓</button>
      </div>
    })}
  </div>
}

export default memo(function Boards({ state, visible, revision, onAdd, onRemove, onSearch }: Props) {
  const { boards, settings } = state
  const [open, setOpen] = useState<string>()
  const [folded, setFolded] = useState(false)
  const interval = Math.max(20000, settings.refreshMs * 2)
  const active = !folded && visible && !settings.paused
  const key = active ? boards.map(v => v.code).join(',') : ''
  const { result, retry } = usePoll(key, summaries, interval, revision)
  useEffect(() => {
    if (!boards.some(v => v.code === open)) setOpen(undefined)
  }, [open, boards])
  return <section className="boards">
    <header>
      <button aria-expanded={!folded} onClick={() => boards.length ? setFolded(!folded) : onSearch()}>
        {folded ? <ChevronRight size={13}/> : <ChevronDown size={13}/>} 自选板块 · {boards.length}
      </button>
      <button onClick={() => { setFolded(false); onSearch() }}>＋ 板块</button>
    </header>
    {!folded && !!boards.length && <div className="board-scroll">
      {boards.map(({ code, name }) => {
        const q = result?.data?.get(code)
        const expanded = open === code
        return <div className="board" key={code}>
          <div className="board-row">
            <button className="board-toggle" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : code)}>
              <span><b>{expanded ? '▾' : '▸'} {q?.name || name}</b>
                {q && <><strong className={directionClass(q.changePercent, settings)}>{percent(q.changePercent)}</strong>
                  <span>主力 <b className={directionClass(q.mainNetInflow, settings)}>{fmtMoney(q.mainNetInflow)}</b></span></>}
              </span>
              {q ? <small><span>领涨 {q.leader ?? '—'}</span><span>涨 {q.rising ?? '—'} / 跌 {q.falling ?? '—'}</span>{stamp(q.timestamp)}</small>
                : <small>{settings.paused ? '已暂停' : result ? '行情获取失败' : '加载中…'}</small>}
            </button>
            {result && (!q || [q.leader, q.rising, q.falling, q.mainNetInflow].includes(null)) &&
              <button className="retry" title="数据缺失，重试" onClick={retry}><RefreshCw size={12}/>重试</button>}
            <button title={'移除' + name} onClick={() => onRemove(code)}><X size={14}/></button>
          </div>
          {expanded && active && <Members revision={revision} code={code} state={state} onAdd={onAdd} interval={interval}/>}
        </div>
      })}
    </div>}
  </section>
})
