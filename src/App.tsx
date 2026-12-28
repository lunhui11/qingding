import Boards, { indices, Indices } from './components/Boards'
import { addWatch } from './boards'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Eye, Flame, LayoutGrid, Moon, Pause, Play, Plus, Rows3, Sun } from 'lucide-react'
import type { AppState, DetailData, HotRankItem, Quote, SectorRankItem, TodoItem, TodoLog, WatchItem } from './types'
import { alertTriggered, calculatePortfolioSummary, calculatePositionProfit, isTradingTime, secid } from './utils'
import TitleBar from './components/TitleBar'
import Decoy from './components/Decoy'
import SettingsPanel from './components/SettingsPanel'
import PortfolioSummaryBar from './components/PortfolioSummaryBar'
import { AddStock, AlertEditor, HotRankPanel, SectorRankPanel } from './components/Panels'
import { mergeAlertRules, mergeDetail, mergeQuote } from './data'
import { createWatchGroup, deleteWatchGroup, filterWatchGroup, moveStockToGroup, renameWatchGroup } from './groups'
import { GroupBar, GroupManager } from './components/WatchGroups'

const StockCard = lazy(() => import('./components/StockCard'))

const fallbackState: AppState = {
  boards: [],
  watchGroups: [],
  watchlist: [],
  alerts: [],
  todos: '',
  todoItems: [],
  todoLogs: [],
  settings: {
    refreshMs: 1000,
    idleRefreshMs: 15000,
    opacity: 0.96,
    theme: 'dark',
    colorMode: 'cn',
    tickerShortcut: 'F8',
    notesShortcut: 'F7',
    hideShortcut: 'F9',
    notifications: true,
    launchAtLogin: false,
    locked: false,
    paused: false,
    commissionRate: 2.5,
    minimumCommission: 5,
    stampDutyRate: 0.05,
    compactMode: false,
    positionsFirst: true,
    watchSortMode: 'change',
    largeOrderThreshold: 200000,
    autoHideEdge: false
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(fallbackState)
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const [details, setDetails] = useState<Record<string, DetailData>>({})
  const [detailFailure, setDetailFailure] = useState<string>()
  const [expanded, setExpanded] = useState<string>()
  const [focused, setFocused] = useState<string>()
  const [decoy, setDecoy] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [boardCode, setBoardCode] = useState<string>()
  const board = state.boards.find(item => item.code === boardCode)
  const boardTrigger = useRef<HTMLButtonElement | null>(null)
  const openBoard = useCallback((code: string, trigger: HTMLButtonElement) => {
    boardTrigger.current = trigger
    setBoardCode(code)
  }, [])
  const closeBoard = useCallback((restoreFocus = true) => {
    setBoardCode(undefined)
    if (restoreFocus) requestAnimationFrame(() => boardTrigger.current?.focus({ preventScroll: true }))
  }, [])
  const [addBoards, setAddBoards] = useState(false)
  const [pinned, setPinned] = useState(true)
  const [visible, setVisible] = useState(!document.hidden)
  const [reconnected, setReconnected] = useState(0)
  const openBoards = useCallback(() => { setAddBoards(true); setAddOpen(true) }, [])
  const closeAdd = useCallback(() => { setAddOpen(false); setAddBoards(false) }, [])
  const [activeGroup, setActiveGroup] = useState('all')
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [alertFor, setAlertFor] = useState<string>()
  const [hotOpen, setHotOpen] = useState(false)
  const [hotRanks, setHotRanks] = useState<HotRankItem[]>([])
  const [hotLoading, setHotLoading] = useState(false)
  const [sectorOpen, setSectorOpen] = useState(false)
  const [sectorRanks, setSectorRanks] = useState<SectorRankItem[]>([])
  const [sectorLoading, setSectorLoading] = useState(false)
  const hotLoadedAt = useRef(0)
  const sectorLoadedAt = useRef(0)
  const [lastUpdated, setLastUpdated] = useState<Date>()
  const [networkError, setNetworkError] = useState(false)
  const [shortcutError, setShortcutError] = useState<string>()
  const [saveError, setSaveError] = useState<string>()
  const [ready, setReady] = useState(false)
  const [draggedId, setDraggedId] = useState<string>()
  const [dragOverId, setDragOverId] = useState<string>()

  const busy = useRef(false)
  const queued = useRef(false)
  const detailRequest = useRef<Promise<DetailData> | undefined>(undefined)
  const detailsRef = useRef(details)
  detailsRef.current = details
  const stateRef = useRef(state)
  stateRef.current = state
  const saveRevision = useRef(0)
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve())
  const unsavedPatch = useRef<Partial<AppState>>({})
  const previousTriggers = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const load = async () => {
      const revision = saveRevision.current
      try {
        await saveQueue.current.catch(() => {})
        if (revision !== saveRevision.current || Object.keys(unsavedPatch.current).length) return
        const loaded = await window.marketFloat.loadState()
        if (revision === saveRevision.current) {
          stateRef.current = loaded
          setState(loaded)
          setReady(true)
        }
      } catch {
        setSaveError('配置读取失败，请重新启动软件')
      }
    }
    load()
    window.marketFloat.shortcutStatus().then(result => setShortcutError(result.error)).catch(() => {})
    const visibility = () => setVisible(!document.hidden)
    const online = () => setReconnected(v => v + 1)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('online', online)
    const off = window.marketFloat.onDecoyChanged(value => {
      setDecoy(value)
      if (value) {
        closeAdd()
        setSettingsOpen(false)
        setGroupsOpen(false)
        setSectorOpen(false)
        setHotOpen(false)
        setAlertFor(undefined)
      }
      load()
    })
    return () => {
      off()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('online', online)
    }
  }, [])

  const save = useCallback((input: Partial<AppState> | ((current: AppState) => Partial<AppState>)) => {
    const patch = typeof input === 'function' ? input(stateRef.current) : input
    const next = { ...stateRef.current, ...patch }
    stateRef.current = next
    setState(next)
    const revision = ++saveRevision.current
    const request = saveQueue.current.catch(() => {}).then(async () => {
      const outgoing = { ...unsavedPatch.current, ...patch }
      try {
        const loaded = await window.marketFloat.saveState(outgoing)
        unsavedPatch.current = {}
        return loaded
      } catch (error) {
        unsavedPatch.current = outgoing
        throw error
      }
    })
    saveQueue.current = request
    return request.then(
      loaded => {
        if (revision === saveRevision.current) {
          stateRef.current = loaded
          setState(loaded)
        }
        setSaveError(undefined)
        return true
      },
      () => {
        setSaveError('保存失败：请检查磁盘空间和文件权限，当前改动尚未保存')
        return false
      }
    )
  }, [])

  const checkAlerts = useCallback((incoming: Quote[]) => {
    const current = stateRef.current
    if (!current.settings.notifications) return
    const now = Date.now()
    for (const alert of current.alerts.filter(a => a.enabled)) {
      const quote = incoming.find(q => secid(q) === alert.secid)
      if (!quote || quote.status === 'offline' || quote.price == null || Date.now() - Date.parse(quote.updatedAt) > 120_000) continue
      const active = alertTriggered(alert, quote)
      const wasActive = previousTriggers.current[alert.id]
      if (active && !wasActive && (!alert.lastTriggered || now - alert.lastTriggered > 300_000)) {
        const unit = alert.metric.startsWith('price') ? '' : '%'
        window.marketFloat.notify(`${quote.name} 触发提醒`, `${alert.metric.includes('Above') ? '已达到' : '已跌至'} ${alert.threshold}${unit}`).catch(() => {})
        save(prev => ({ alerts: prev.alerts.map(rule => rule.id === alert.id ? { ...rule, lastTriggered: now } : rule) })).catch(() => {})
      }
      previousTriggers.current[alert.id] = active
    }
  }, [save])

  const refresh = useCallback(async () => {
    const current = stateRef.current
    const items = [...new Map([...indices, ...current.watchlist.filter(v => !v.hidden)].map(v => [secid(v), v])).values()]
    if (!ready || current.settings.paused) return
    if (busy.current) { queued.current = true; return }
    busy.current = true
    try {
      const incoming: Quote[] = []
      for (let i = 0; i < items.length; i += 100) {
        incoming.push(...await window.marketFloat.fetchQuotes(items.slice(i, i + 100)))
      }
      if (stateRef.current.settings.paused) return
      setQuotes(old => Object.fromEntries(incoming.map(v => [secid(v), mergeQuote(v, old[secid(v)])])))
      const times = incoming.filter(v => v.price != null && v.status !== 'offline').map(v => Date.parse(v.updatedAt)).filter(Number.isFinite)
      if (times.length) setLastUpdated(new Date(Math.max(...times)))
      setNetworkError(!incoming.length || incoming.every(v => v.status === 'offline'))
      checkAlerts(incoming)
    } catch {
      setNetworkError(true)
      setQuotes(old => Object.fromEntries(Object.entries(old).map(([k, v]) => [k, { ...v, status: 'delayed' }])))
    } finally {
      busy.current = false
      if (queued.current) { queued.current = false; void refresh() }
    }
  }, [checkAlerts, ready])

  const symbols = useMemo(() => state.watchlist.filter(v => !v.hidden).map(secid).sort().join(','), [state.watchlist])
  useEffect(() => {
    const ids = new Set(symbols.split(','))
    setDetails(old => Object.fromEntries(Object.entries(old).filter(([id]) => ids.has(id))))
  }, [symbols])
  const activeMarkets = useMemo(() => symbols.includes('HK.') ? ['SH', 'SZ', 'HK'] as const : ['SH', 'SZ'] as const, [symbols])
  const hasEnabledAlerts = useMemo(
    () => state.settings.notifications && state.alerts.some(a => a.enabled),
    [state.settings.notifications, state.alerts]
  )

  useEffect(() => {
    if (!ready || state.settings.paused) return
    if ((decoy || !visible) && !hasEnabledAlerts) return
    const chooseDelay = () => {
      if (decoy || document.hidden) return stateRef.current.settings.idleRefreshMs
      return isTradingTime(new Date(), activeMarkets) ? stateRef.current.settings.refreshMs : 60_000
    }
    let stopped = false
    let timer: number
    const tick = async () => {
      const started = Date.now()
      await refresh()
      if (!stopped) timer = window.setTimeout(tick, Math.max(500, chooseDelay() - (Date.now() - started)))
    }
    if (!decoy && visible) void tick()
    else timer = window.setTimeout(tick, chooseDelay())
    return () => { stopped = true; clearTimeout(timer) }
  }, [refresh, decoy, ready, state.settings.paused, state.settings.refreshMs, state.settings.idleRefreshMs, hasEnabledAlerts, activeMarkets, visible, reconnected])

  const expandedItem = useMemo(
    () => (expanded ? state.watchlist.find(v => secid(v) === expanded && !v.hidden) : undefined),
    [expanded, state.watchlist]
  )
  const expandedKey = expandedItem ? `${expandedItem.market}.${expandedItem.code}` : undefined

  useEffect(() => {
    if (!expandedKey || !visible || decoy || state.settings.paused) return
    const item = stateRef.current.watchlist.find(v => secid(v) === expandedKey && !v.hidden)
    if (!item) return
    let cancelled = false
    let timer: number | undefined
    let historyLoadedAt = 0
    const load = async () => {
      if (detailRequest.current) { try { await detailRequest.current } catch {} }
      if (cancelled) return
      const history = Date.now() - historyLoadedAt >= (detailsRef.current[expandedKey]?.klines.length ? 300_000 : 30_000)
      if (history) historyLoadedAt = Date.now()
      const request = window.marketFloat.fetchDetail(item, history ? 'full' : 'live', stateRef.current.settings.largeOrderThreshold)
      detailRequest.current = request
      try {
        const loaded = await request
        if (!cancelled) {
          setDetailFailure(!loaded.trades.length && !loaded.intraday.length && !loaded.book ? expandedKey : undefined)
          setDetails(old => {
            const next = { ...old, [expandedKey]: mergeDetail(loaded, old[expandedKey]) }
            // Only the open tape renders the latest 40 prints. Preserve the computed flow metrics for sorting.
            if (next[expandedKey].trades.length > 40) next[expandedKey].trades = next[expandedKey].trades.slice(-40)
            return next
          })
          if (history && loaded.klines.length) historyLoadedAt = Date.now()
        }
      } catch { if (!cancelled) setDetailFailure(expandedKey) }
      finally { if (detailRequest.current === request) detailRequest.current = undefined }
      if (!cancelled) {
        const trading = isTradingTime(new Date(), [item.market])
        timer = window.setTimeout(load, document.hidden ? stateRef.current.settings.idleRefreshMs : trading ? 3000 : 60_000)
      }
    }
    load()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [expandedKey, visible, reconnected, decoy, state.settings.paused, state.settings.largeOrderThreshold, state.settings.idleRefreshMs])

  const loadHotRanks = useCallback((force = false) => {
    if (!force && Date.now() - hotLoadedAt.current < 30_000) return
    setHotLoading(true)
    window.marketFloat.fetchHotRank()
      .then(items => { setHotRanks(items); hotLoadedAt.current = Date.now() })
      .catch(() => { hotLoadedAt.current = 0; setHotRanks([]) })
      .finally(() => setHotLoading(false))
  }, [])

  const loadSectorRanks = useCallback((force = false) => {
    if (!force && Date.now() - sectorLoadedAt.current < 30_000) return
    setSectorLoading(true)
    window.marketFloat.fetchSectorRank()
      .then(items => { setSectorRanks(items); sectorLoadedAt.current = Date.now() })
      .catch(() => { sectorLoadedAt.current = 0; setSectorRanks([]) })
      .finally(() => setSectorLoading(false))
  }, [])

  useEffect(() => { if (hotOpen) loadHotRanks(false) }, [hotOpen, loadHotRanks])
  useEffect(() => { if (sectorOpen) loadSectorRanks(false) }, [sectorOpen, loadSectorRanks])

  const toggleDetail = useCallback((item: WatchItem) => {
    const id = secid(item)
    setFocused(id)
    setExpanded(current => current === id ? undefined : id)
  }, [])

  const updateSettings = useCallback(async (settings: AppState['settings']) => {
    try {
      const previous = stateRef.current.settings
      if (!await save({ settings })) return
      if (previous.opacity !== settings.opacity) await window.marketFloat.setWindowOpacity(settings.opacity)
      if (previous.locked !== settings.locked) await window.marketFloat.setWindowLocked(settings.locked)
      if (previous.autoHideEdge !== settings.autoHideEdge) await window.marketFloat.setAutoHideEdge(settings.autoHideEdge)
      if (previous.launchAtLogin !== settings.launchAtLogin) await window.marketFloat.setLaunchAtLogin(settings.launchAtLogin)
    } catch {
      setSaveError('设置保存或应用失败，请重试')
    }
  }, [save])

  const applyShortcuts = useCallback(async (ticker: string, notes: string, hide: string) => {
    try {
      const result = await window.marketFloat.updateShortcut(ticker, notes, hide)
      setShortcutError(result.error)
      if (result.ok) await save(current => ({ settings: { ...current.settings, ...result.values } }))
    } catch {
      setShortcutError('快捷键应用失败，请重试')
    }
  }, [save])

  const exportConfig = useCallback(async () => {
    try {
      const result = await window.marketFloat.exportConfig()
      if (result.ok) return `已导出到 ${result.path ?? '本地文件'}`
      return result.error
    } catch {
      return '导出配置失败'
    }
  }, [])

  const importConfig = useCallback(async () => {
    try {
      const result = await window.marketFloat.importConfig()
      if (result.ok && result.state) {
        stateRef.current = result.state
        setState(result.state)
        return '配置已导入并立即生效'
      }
      return result.error
    } catch {
      return '导入配置失败'
    }
  }, [])

  const removeBoard = useCallback((code: string) => {
    setBoardCode(undefined)
    void save(current => ({ boards: current.boards.filter(item => item.code !== code) }))
  }, [save])

  const addMember = useCallback((item: WatchItem, position: boolean) => {
    void save(current => ({ watchlist: addWatch(current.watchlist, item,
      current.watchGroups.some(group => group.id === activeGroup) ? activeGroup : undefined) }))
    if (position) {
      setBoardCode(undefined)
      setActiveGroup('all')
      setExpanded(secid(item))
      setFocused(secid(item))
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>(`[data-stock-id="${secid(item)}"] .position-form input`)
        input?.focus()
        input?.scrollIntoView({ block: 'center' })
      })
    }
  }, [activeGroup, save])

  const handleMoveGroup = useCallback((id: string, groupId: string | undefined) => {
    void save(current => moveStockToGroup(current, id, groupId))
  }, [save])

  const handleSavePosition = useCallback((id: string, position: Pick<WatchItem, 'costPrice' | 'holdingLots' | 'lotSize'>) => {
    void save(current => ({ watchlist: current.watchlist.map(v => secid(v) === id ? { ...v, ...position } : v) }))
  }, [save])

  const handleHide = useCallback((id: string) => {
    void save(current => ({ watchlist: current.watchlist.map(v => secid(v) === id ? { ...v, hidden: true } : v) }))
  }, [save])

  const handleDelete = useCallback((id: string) => {
    setAlertFor(current => current === id ? undefined : current)
    void save(current => ({
      watchlist: current.watchlist.filter(v => secid(v) !== id),
      alerts: current.alerts.filter(rule => rule.secid !== id)
    }))
  }, [save])

  const handleDropReorder = useCallback((targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(undefined)
      setDragOverId(undefined)
      return
    }
    void save(current => {
      const list = [...current.watchlist]
      const from = list.findIndex(item => secid(item) === draggedId)
      const to = list.findIndex(item => secid(item) === targetId)
      if (from < 0 || to < 0) return {}
      const [moved] = list.splice(from, 1)
      list.splice(to, 0, moved)
      return { watchlist: list }
    })
    setDraggedId(undefined)
    setDragOverId(undefined)
  }, [draggedId, save])

  const visibleItems = useMemo(() => {
    const list = filterWatchGroup(state.watchlist, activeGroup)
    const position = (item: WatchItem) => item.costPrice != null && (item.holdingLots ?? 0) > 0
    const sortValue = (item: WatchItem) => {
      const id = secid(item)
      const quote = quotes[id]
      const detail = details[id]
      if (state.settings.watchSortMode === 'change') return quote?.changePercent ?? -Infinity
      if (state.settings.watchSortMode === 'mainFlow') return quote?.mainNetInflow ?? -Infinity
      if (state.settings.watchSortMode === 'flow5m') return detail?.flow5m ?? -Infinity
      if (state.settings.watchSortMode === 'flow10m') return detail?.flow10m ?? -Infinity
      if (state.settings.watchSortMode === 'volumeRatio') return quote?.volumeRatio ?? -Infinity
      if (state.settings.watchSortMode === 'profit') return calculatePositionProfit(quote?.price ?? null, item.costPrice, item.holdingLots, item.lotSize ?? 100, state.settings)?.amount ?? -Infinity
      return 0
    }
    return [...list].sort((a, b) => {
      if (state.settings.positionsFirst && position(a) !== position(b)) return position(a) ? -1 : 1
      return state.settings.watchSortMode === 'manual' ? 0 : sortValue(b) - sortValue(a)
    })
  }, [state.watchlist, state.settings, quotes, details, activeGroup])

  const portfolioSummary = useMemo(
    () => calculatePortfolioSummary(visibleItems, quotes, state.settings),
    [visibleItems, quotes, state.settings]
  )

  useEffect(() => {
    if (activeGroup !== 'all' && activeGroup !== 'ungrouped' && !state.watchGroups.some(group => group.id === activeGroup)) setActiveGroup('all')
    if (expanded && !visibleItems.some(item => secid(item) === expanded)) setExpanded(undefined)
    if (focused && !visibleItems.some(item => secid(item) === focused)) setFocused(undefined)
  }, [activeGroup, state.watchGroups, visibleItems, expanded, focused])

  useEffect(() => {
    if (!settingsOpen && !groupsOpen && !addOpen && !hotOpen && !sectorOpen && !alertFor) return
    const onEsc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (alertFor) setAlertFor(undefined)
      else if (addOpen) closeAdd()
      else if (hotOpen) setHotOpen(false)
      else if (sectorOpen) setSectorOpen(false)
      else if (groupsOpen) setGroupsOpen(false)
      else if (settingsOpen) setSettingsOpen(false)
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [settingsOpen, groupsOpen, addOpen, hotOpen, sectorOpen, alertFor])

  useEffect(() => {
    if (decoy || settingsOpen || groupsOpen || addOpen || hotOpen || sectorOpen || alertFor) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null
      if (event.isComposing || target?.closest('input,textarea,select,[contenteditable="true"]')) return
      if (event.ctrlKey && event.key.toLowerCase() === 'k') { event.preventDefault(); setAddOpen(true); return }
      if (event.key === 'F5') { event.preventDefault(); setReconnected(n => n + 1); return }
      if (board) {
        if (event.key === 'Escape') { event.preventDefault(); closeBoard() }
        return
      }
      if (target?.closest('button') && !target.closest('.stock-main')) return
      if (event.key === 'Enter' && target?.closest('.stock-main')) return
      if (event.key === 'Escape') { setExpanded(undefined); setFocused(undefined); return }
      if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key) || !visibleItems.length) return
      event.preventDefault()
      if (event.key === 'Enter') {
        const id = focused ?? secid(visibleItems[0])
        setFocused(id)
        setExpanded(current => current === id ? undefined : id)
        return
      }
      const current = visibleItems.findIndex(item => secid(item) === (focused ?? expanded))
      const offset = event.key === 'ArrowDown' ? 1 : -1
      const index = current < 0 ? 0 : (current + offset + visibleItems.length) % visibleItems.length
      const id = secid(visibleItems[index])
      setFocused(id)
      setExpanded(id)
      requestAnimationFrame(() => {
        const button = document.querySelector<HTMLButtonElement>(`[data-stock-id="${id}"] .stock-main`)
        button?.focus({ preventScroll: true })
        button?.scrollIntoView({ block: 'nearest' })
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [board, closeBoard, decoy, settingsOpen, groupsOpen, addOpen, hotOpen, sectorOpen, alertFor, visibleItems, focused, expanded])

  const endDrag = useCallback(() => { setDraggedId(undefined); setDragOverId(undefined) }, [])
  const backupData = Object.values(quotes).some(v => v.status !== 'live')
  const status = state.settings.paused
    ? '已暂停'
    : networkError
      ? '连接异常'
      : lastUpdated
        ? `${lastUpdated.toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })} ${backupData ? '延迟/备用' : '更新'}`
        : '正在连接'

  const settingsPanel = settingsOpen && (
    <SettingsPanel
      value={state.settings}
      onChange={updateSettings}
      onShortcuts={applyShortcuts}
      onExport={exportConfig}
      onImport={importConfig}
      onClose={() => setSettingsOpen(false)}
      shortcutError={shortcutError}
      notesOnly={decoy}
    />
  )

  if (!ready) {
    return (
      <main className="decoy-v2">
        <h1>今日规划</h1>
        <p>正在读取本机便签…</p>
        {saveError && <><p className="error">{saveError}</p><button onClick={() => window.location.reload()}>重新读取</button></>}
      </main>
    )
  }

  if (decoy) {
    return (
      <>
        <Decoy
          items={state.todoItems}
          logs={state.todoLogs}
          onSettings={() => setSettingsOpen(true)}
          error={saveError ?? shortcutError}
          onItemsChange={(todoItems: TodoItem[]) => save({ todoItems })}
          onLogsChange={(todoLogs: TodoLog[]) => save({ todoLogs })}
          onSaveLog={(log: TodoLog) => save(current => ({ todoLogs: [log, ...current.todoLogs].slice(0, 180) }))}
        />
        {settingsPanel}
      </>
    )
  }

  const canDragSort = state.settings.watchSortMode === 'manual'

  return (
    <div className={`app-shell ${state.settings.compactMode ? 'compact' : ''}`} data-theme={state.settings.theme} data-colors={state.settings.colorMode}>
      <TitleBar
        pinned={pinned}
        onPin={() => window.marketFloat.setPinned(!pinned).then(() => setPinned(!pinned)).catch(() => setSaveError('置顶切换失败'))}
        locked={state.settings.locked}
        status={status}
        onDecoy={() => void window.marketFloat.setDecoy(true)}
        onLock={() => updateSettings({ ...state.settings, locked: !state.settings.locked })}
        onSettings={() => setSettingsOpen(true)}
        onHide={() => window.marketFloat.hideWindow()}
      />
      {(saveError || shortcutError) && <p className="error app-error">{saveError ?? shortcutError}</p>}
      <div className="watch-page" hidden={!!board}>
      <div className="toolbar compact-toolbar">
        <div className="toolbar-label"><span className="eyebrow">WATCHLIST</span></div>
        <div className="tool-actions">
          <button className={state.settings.compactMode ? 'active' : ''} title="切换紧凑列表" onClick={() => updateSettings({ ...state.settings, compactMode: !state.settings.compactMode })}><Rows3 size={15} /></button>
          <button title={state.settings.theme === 'dark' ? '切换亮色' : '切换暗色'} onClick={() => updateSettings({ ...state.settings, theme: state.settings.theme === 'dark' ? 'light' : 'dark' })}>{state.settings.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>
          <button title="热门板块 TOP 10" onClick={() => setSectorOpen(true)}><LayoutGrid size={15} /></button>
          <button title="热度榜 TOP 10" onClick={() => setHotOpen(true)}><Flame size={15} /></button>
          <button className={state.settings.paused ? 'active' : ''} title={state.settings.paused ? '继续刷新' : '暂停刷新'} onClick={() => updateSettings({ ...state.settings, paused: !state.settings.paused })}>{state.settings.paused ? <Play size={15} /> : <Pause size={15} />}</button>
          <button className="add" title="添加 (Ctrl+K)" onClick={() => setAddOpen(true)}><Plus size={15} /><span>添加</span></button>
        </div>
      </div>
      <Indices quotes={quotes}/>
      </div>
      <Boards detail={board} onOpen={openBoard} onBack={closeBoard} revision={reconnected} state={state} visible={visible} onRemove={removeBoard} onAdd={addMember} onSearch={openBoards}/>
      <div className="watch-page" hidden={!!board}>
      <div className="list-controls">
        <GroupBar groups={state.watchGroups} items={state.watchlist} active={activeGroup} onSelect={setActiveGroup} onManage={() => setGroupsOpen(true)} />
        {portfolioSummary && <PortfolioSummaryBar summary={portfolioSummary} settings={state.settings} />}
        {!!visibleItems.length && (
          <div className="scan-summary">
            <span><Activity size={12} />快捷排序{canDragSort ? ' · 可拖拽' : ''}</span>
            <select title="自选排序" value={state.settings.watchSortMode} onChange={e => updateSettings({ ...state.settings, watchSortMode: e.target.value as AppState['settings']['watchSortMode'] })}>
              <option value="manual">自选顺序</option>
              <option value="change">涨幅</option>
              <option value="mainFlow">主力净流入</option>
              <option value="flow5m">5分钟资金</option>
              <option value="flow10m">10分钟资金</option>
              <option value="volumeRatio">量比</option>
              <option value="profit">持仓盈亏</option>
            </select>
          </div>
        )}
        <div className="column-head"><span>标的 / 资金动向</span><span>最新 / 涨跌</span></div>
      </div>
      <section className="watchlist">
        <Suspense fallback={<div className="empty">加载自选…</div>}>
          {visibleItems.map(item => {
            const id = secid(item)
            return (
              <StockCard
                key={id}
                item={item}
                quote={quotes[id]}
                detail={details[id]}
                failed={detailFailure === id}
                open={expanded === id}
                focused={focused === id}
                draggable={canDragSort}
                dragOver={dragOverId === id && draggedId !== id}
                settings={state.settings}
                watchGroups={state.watchGroups}
                onToggle={toggleDetail}
                onMoveGroup={handleMoveGroup}
                onSavePosition={handleSavePosition}
                onOpenAlert={setAlertFor}
                onHide={handleHide}
                onDelete={handleDelete}
                onDragStart={setDraggedId}
                onDragOver={setDragOverId}
                onDrop={handleDropReorder}
                onDragEnd={endDrag}
              />
            )
          })}
        </Suspense>
        {!visibleItems.length && (
          <div className="empty">
            <Eye size={26} />
            <b>{activeGroup === 'all' ? '还没有自选标的' : '这个分组还没有股票'}</b>
            <span>{activeGroup === 'all' ? '添加股票后，会在这里低调刷新' : '可从全部自选移动股票，或直接添加股票'}</span>
            <button onClick={() => setAddOpen(true)}>添加股票</button>
          </div>
        )}
      </section>
      <footer className="app-footer">
        <span className={networkError || backupData ? 'warn' : ''}>
          <i />{state.settings.paused ? '刷新已暂停' : networkError ? '连接异常' : backupData ? '延迟/备用 · 请注意数据时间' : `${isTradingTime(new Date(), activeMarkets) ? state.settings.refreshMs / 1000 : 60} 秒刷新`}
        </span>
        <span>主力 = 大单 + 超大单净额</span>
      </footer>
      </div>
      {settingsPanel}
      {groupsOpen && (
        <GroupManager
          groups={state.watchGroups}
          onCreate={(name, id) => save(current => createWatchGroup(current, name, id))}
          onRename={(id, name) => save(current => renameWatchGroup(current, id, name))}
          onDelete={id => save(current => deleteWatchGroup(current, id))}
          onClose={() => setGroupsOpen(false)}
        />
      )}
      {addOpen && (
        <AddStock
          state={state}
          initialBoards={addBoards}
          targetGroupId={state.watchGroups.some(group => group.id === activeGroup) ? activeGroup : undefined}
          onSave={save}
          onClose={closeAdd}
        />
      )}
      {hotOpen && <HotRankPanel items={hotRanks} loading={hotLoading} state={state} onRefresh={() => loadHotRanks(true)} onSave={save} onClose={() => setHotOpen(false)} />}
      {sectorOpen && <SectorRankPanel items={sectorRanks} loading={sectorLoading} state={state} onRefresh={() => loadSectorRanks(true)} onSave={save} onClose={() => setSectorOpen(false)} />}
      {alertFor && (
        <AlertEditor
          stock={state.watchlist.find(v => secid(v) === alertFor)!}
          alerts={state.alerts.filter(a => a.secid === alertFor)}
          onSave={alerts => save(current => ({ alerts: mergeAlertRules(current.alerts, alertFor, alerts) }))}
          onClose={() => setAlertFor(undefined)}
        />
      )}
    </div>
  )
}
