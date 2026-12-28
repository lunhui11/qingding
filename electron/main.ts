import { boardDirectory, boardQuotes, boardMembers } from './boards'
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, screen, Tray } from 'electron'
import path from 'node:path'
import { appendFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { fetchDetail, fetchHotRank, fetchQuotes, fetchSectorRank, fetchSectorStocks, searchStocks } from './market'
import { getState, normalizeState, patchState } from './store'
import { createShortcutRegistry } from './shortcuts'
import type { Market, SectorRankItem, WatchItem } from './types'

process.env.ELECTRON_DISABLE_LOGGING = 'true'
app.commandLine.appendSwitch('disable-logging')

let win: BrowserWindow | null = null
let tray: Tray | null = null
let decoy = true
let quitting = false
let saveBoundsTimer: NodeJS.Timeout | undefined
let edgePollTimer: NodeJS.Timeout | undefined
let edgeGraceUntil = 0
let dockedEdge: 'left' | 'right' | 'top' | null = null
let restoredBounds: Electron.Rectangle | null = null
let shortcutError: string | undefined

const MAX_ERROR_LOG_BYTES = 1_048_576
const themeBackground = (theme: 'dark' | 'light') => theme === 'light' ? '#f5f7fa' : '#101418'

function recordError(error: unknown) {
  try {
    const logPath = path.join(app.getPath('userData'), 'error.log')
    if (existsSync(logPath) && statSync(logPath).size >= MAX_ERROR_LOG_BYTES) {
      renameSync(logPath, `${logPath}.1`)
    }
    appendFileSync(logPath, `${new Date().toISOString()} ${error instanceof Error ? error.stack : String(error)}\n`)
  } catch {}
}

function isValidMarket(value: unknown): value is Market {
  return value === 'SH' || value === 'SZ' || value === 'BJ' || value === 'HK'
}

function sanitizeWatchItem(input: unknown): WatchItem | null {
  if (!input || typeof input !== 'object') return null
  const item = input as Partial<WatchItem>
  if (!isValidMarket(item.market) || typeof item.code !== 'string' || !/^\d{1,6}$/.test(item.code)) return null
  if (item.market === 'HK' && item.code.length > 5) return null
  return {
    market: item.market,
    code: item.code.padStart(item.market === 'HK' ? 5 : 6, '0'),
    name: typeof item.name === 'string' ? item.name.slice(0, 60) : item.code
  }
}

function sanitizeWatchItems(input: unknown): WatchItem[] {
  if (!Array.isArray(input)) return []
  const result: WatchItem[] = []
  for (const item of input.slice(0, 120)) {
    const clean = sanitizeWatchItem(item)
    if (clean) result.push(clean)
  }
  return result
}

function sanitizeSector(input: unknown): SectorRankItem | null {
  if (!input || typeof input !== 'object') return null
  const sector = input as Partial<SectorRankItem>
  if (typeof sector.code !== 'string' || !/^[A-Za-z0-9]{2,20}$/.test(sector.code)) return null
  if (sector.kind !== 'industry' && sector.kind !== 'concept') return null
  return {
    code: sector.code,
    name: typeof sector.name === 'string' ? sector.name.slice(0, 60) : sector.code,
    kind: sector.kind,
    changePercent: typeof sector.changePercent === 'number' && Number.isFinite(sector.changePercent) ? sector.changePercent : null,
    mainNetInflow: typeof sector.mainNetInflow === 'number' && Number.isFinite(sector.mainNetInflow) ? sector.mainNetInflow : null,
    mainNetRatio: typeof sector.mainNetRatio === 'number' && Number.isFinite(sector.mainNetRatio) ? sector.mainNetRatio : null
  }
}

function undockWindow() {
  if (!win || win.isDestroyed() || !dockedEdge || !restoredBounds) return
  win.setBounds(restoredBounds, false)
  dockedEdge = null
  restoredBounds = null
}

function showWindow() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  undockWindow()
  edgeGraceUntil = Date.now() + 1800
  win.show()
  win.focus()
}

const shortcuts = createShortcutRegistry(globalShortcut, {
  tickerShortcut: () => { setDecoy(false); showWindow() },
  notesShortcut: () => { setDecoy(true); showWindow() },
  hideShortcut: () => { if (win?.isVisible()) win.hide(); else showWindow() }
})

function sendDecoy() { win?.webContents.send('decoy:changed', decoy); buildTrayMenu() }
function setDecoy(value: boolean) { decoy = value; sendDecoy(); return decoy }
function toggleDecoy() { if (!win?.isVisible()) win?.show(); undockWindow(); win?.focus(); return setDecoy(!decoy) }

function normalizeBounds(saved?: Electron.Rectangle) {
  const area = screen.getDisplayMatching(saved ?? { x: 0, y: 0, width: 420, height: 560 }).workArea
  const width = Math.min(Math.max(saved?.width ?? 420, 360), area.width)
  const height = Math.min(Math.max(saved?.height ?? 560, 420), area.height)
  const x = Math.max(area.x, Math.min(saved?.x ?? area.x + area.width - width - 24, area.x + area.width - width))
  const y = Math.max(area.y, Math.min(saved?.y ?? area.y + 24, area.y + area.height - height))
  return { x, y, width, height }
}

function checkEdgeAutoHide() {
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return
  if (!getState().settings.autoHideEdge) {
    undockWindow()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const bounds = win.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea
  const inside =
    cursor.x >= bounds.x - 8 && cursor.x <= bounds.x + bounds.width + 8 &&
    cursor.y >= bounds.y - 8 && cursor.y <= bounds.y + bounds.height + 8

  if (dockedEdge) {
    if (inside) undockWindow()
    return
  }
  if (inside || Date.now() < edgeGraceUntil) return

  const SNAP = 12
  const PEEK = 6
  if (bounds.x <= area.x + SNAP) {
    restoredBounds = bounds
    dockedEdge = 'left'
    win.setBounds({ ...bounds, x: area.x - bounds.width + PEEK }, false)
  } else if (bounds.x + bounds.width >= area.x + area.width - SNAP) {
    restoredBounds = bounds
    dockedEdge = 'right'
    win.setBounds({ ...bounds, x: area.x + area.width - PEEK }, false)
  } else if (bounds.y <= area.y + SNAP) {
    restoredBounds = bounds
    dockedEdge = 'top'
    win.setBounds({ ...bounds, y: area.y - bounds.height + PEEK }, false)
  }
}

function syncEdgeAutoHide(enabled: boolean) {
  if (edgePollTimer) { clearInterval(edgePollTimer); edgePollTimer = undefined }
  if (!enabled) { undockWindow(); return }
  edgePollTimer = setInterval(checkEdgeAutoHide, 250)
}

function createWindow() {
  const saved = getState()
  const bounds = normalizeBounds(saved.windowBounds)
  win = new BrowserWindow({
    ...bounds, minWidth: 360, minHeight: 420, frame: false, transparent: false, alwaysOnTop: true,
    show: false, backgroundColor: themeBackground(saved.settings.theme), opacity: saved.settings.opacity, icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.setMovable(!saved.settings.locked)
  win.setResizable(!saved.settings.locked)
  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) win.loadURL(devUrl)
  else win.loadFile(path.join(__dirname, '../dist/index.html'))
  win.once('ready-to-show', () => win?.show())
  win.on('close', e => { if (!quitting) { e.preventDefault(); win?.hide() } })
  win.on('move', scheduleSaveBounds)
  win.on('resize', scheduleSaveBounds)
  syncEdgeAutoHide(saved.settings.autoHideEdge)
}

function scheduleSaveBounds() {
  if (dockedEdge) return
  edgeGraceUntil = Date.now() + 600
  clearTimeout(saveBoundsTimer)
  saveBoundsTimer = setTimeout(() => {
    try {
      if (win && !win.isDestroyed() && !win.isMaximized() && !dockedEdge) patchState({ windowBounds: win.getBounds() })
    } catch (error) { recordError(error) }
  }, 300)
}

function trayIcon() {
  return nativeImage.createFromPath(path.join(__dirname, '../build/icon.png')).resize({ width: 16, height: 16 })
}

function buildTrayMenu() {
  if (!tray) return
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: win?.isVisible() ? '隐藏窗口' : '显示窗口', click: () => win?.isVisible() ? win.hide() : showWindow() },
    { label: getState().settings.paused ? '继续刷新' : '暂停刷新', click: () => { try { const s = getState(); patchState({ settings: { ...s.settings, paused: !s.settings.paused } }); sendDecoy() } catch (error) { recordError(error) } } },
    { type: 'separator' },
    { label: '退出轻盯', click: () => { quitting = true; app.quit() } }
  ]))
}

function createTray() {
  tray = new Tray(trayIcon())
  tray.setToolTip('轻盯')
  tray.on('click', () => { if (win?.isVisible()) win.hide(); else showWindow() })
  buildTrayMenu()
}

function setupIpc() {
  ipcMain.handle('state:load', () => ({ ...getState(), settings: { ...getState().settings, ...shortcuts.values() } }))
  ipcMain.handle('state:save', (_, patch) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return getState()
    if (patch.settings) patch = { ...patch, settings: { ...patch.settings, ...shortcuts.values() } }
    const state = patchState(patch)
    if (patch.settings) {
      win?.setBackgroundColor(themeBackground(state.settings.theme))
      buildTrayMenu()
    }
    return state
  })
  ipcMain.handle('market:quotes', async (_, items) => {
    const clean = sanitizeWatchItems(items)
    if (!clean.length) return []
    try { return await fetchQuotes(clean) } catch (error) { recordError(error); throw error }
  })
  ipcMain.handle('market:detail', (_, item, scope, threshold) => {
    const clean = sanitizeWatchItem(item)
    if (!clean) throw new Error('Invalid stock identifier')
    const safeScope = scope === 'live' || scope === 'history' || scope === 'full' ? scope : 'full'
    const safeThreshold = Number.isFinite(Number(threshold)) ? Number(threshold) : 200_000
    return fetchDetail(clean, safeScope, safeThreshold)
  })
  ipcMain.handle('boards:directory', boardDirectory)
  ipcMain.handle('boards:quotes', (_, codes) => boardQuotes(codes))
  ipcMain.handle('boards:members', (_, code) => boardMembers(code))
  ipcMain.handle('window:pinned', (_, pinned) => win?.setAlwaysOnTop(Boolean(pinned)))
  ipcMain.handle('market:hot-rank', () => fetchHotRank())
  ipcMain.handle('market:sector-rank', () => fetchSectorRank())
  ipcMain.handle('market:sector-stocks', (_, sector) => {
    const clean = sanitizeSector(sector)
    if (!clean) return []
    return fetchSectorStocks(clean)
  })
  ipcMain.handle('market:search', (_, query) => searchStocks(String(query ?? '').slice(0, 30)))
  ipcMain.handle('window:toggle-decoy', toggleDecoy)
  ipcMain.handle('window:set-decoy', (_, value) => setDecoy(Boolean(value)))
  ipcMain.handle('window:opacity', (_, value) => {
    const n = Number(value)
    if (Number.isFinite(n)) win?.setOpacity(Math.min(1, Math.max(0.55, n)))
  })
  ipcMain.handle('window:locked', (_, value) => {
    const locked = Boolean(value)
    win?.setMovable(!locked)
    win?.setResizable(!locked)
  })
  ipcMain.handle('window:auto-hide-edge', (_, value) => syncEdgeAutoHide(Boolean(value)))
  ipcMain.handle('config:export', async () => {
    if (!win) return { ok: false, error: '窗口未就绪' }
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '导出轻盯配置',
      defaultPath: 'qingding-config.json',
      filters: [{ name: 'JSON 配置文件', extensions: ['json'] }]
    })
    if (canceled || !filePath) return { ok: false }
    try {
      const { windowBounds: _bounds, ...exportable } = getState()
      writeFileSync(filePath, JSON.stringify(exportable, null, 2), 'utf8')
      return { ok: true, path: filePath }
    } catch (error) {
      recordError(error)
      return { ok: false, error: '写入导出文件失败' }
    }
  })
  ipcMain.handle('config:import', async () => {
    if (!win) return { ok: false, error: '窗口未就绪' }
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '导入轻盯配置',
      properties: ['openFile'],
      filters: [{ name: 'JSON 配置文件', extensions: ['json'] }]
    })
    if (canceled || !filePaths.length) return { ok: false }
    try {
      const raw = JSON.parse(readFileSync(filePaths[0], 'utf8'))
      const normalized = normalizeState(raw)
      const next = patchState({
        boards: normalized.boards,
        watchGroups: normalized.watchGroups,
        watchlist: normalized.watchlist,
        alerts: normalized.alerts,
        todos: normalized.todos,
        todoItems: normalized.todoItems,
        todoLogs: normalized.todoLogs,
        settings: { ...normalized.settings, ...shortcuts.values() }
      })
      win.setOpacity(next.settings.opacity)
      win.setMovable(!next.settings.locked)
      win.setResizable(!next.settings.locked)
      syncEdgeAutoHide(next.settings.autoHideEdge)
      buildTrayMenu()
      return { ok: true, state: next }
    } catch (error) {
      recordError(error)
      return { ok: false, error: '导入失败：文件不是有效的轻盯配置 JSON' }
    }
  })
  ipcMain.handle('shortcut:status', () => ({ values: shortcuts.values(), error: shortcutError }))
  ipcMain.handle('shortcut:update', (_, tickerValue, notesValue, hideValue) => {
    const result = shortcuts.update({ tickerShortcut: String(tickerValue ?? ''), notesShortcut: String(notesValue ?? ''), hideShortcut: String(hideValue ?? '') })
    shortcutError = result.error
    if (result.ok) {
      try { patchState({ settings: { ...getState().settings, ...result.values } }) } catch (error) {
        recordError(error)
        shortcutError = '快捷键已生效，但保存失败；重启前请重试应用'
        return { ...result, error: shortcutError }
      }
    }
    return result
  })
  ipcMain.handle('app:launch-at-login', (_, value) => app.setLoginItemSettings({ openAtLogin: Boolean(value), path: process.execPath }))
  ipcMain.handle('notify', (_, title, body) => {
    if (Notification.isSupported()) new Notification({ title: String(title ?? '').slice(0, 80), body: String(body ?? '').slice(0, 200), silent: true }).show()
  })
  ipcMain.handle('window:hide', () => win?.hide())
  ipcMain.handle('app:quit', () => { quitting = true; app.quit() })
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) app.quit()
else {
  app.on('second-instance', showWindow)
  app.whenReady().then(() => {
    setupIpc()
    const registered = shortcuts.initialize(getState().settings)
    shortcutError = registered.error
    const { error: _err, ...values } = registered
    if (Object.entries(values).some(([key, value]) => getState().settings[key as keyof typeof values] !== value)) {
      try { patchState({ settings: { ...getState().settings, ...values } }) } catch (error) {
        recordError(error)
        shortcutError = `${shortcutError ?? ''} 快捷键配置未能保存`
      }
    }
    createWindow()
    createTray()
  }).catch(error => { recordError(error); app.quit() })
}

app.on('activate', () => win ? showWindow() : createWindow())
app.on('before-quit', () => {
  quitting = true
  undockWindow()
  clearTimeout(saveBoundsTimer)
  if (edgePollTimer) clearInterval(edgePollTimer)
  globalShortcut.unregisterAll()
})
app.on('window-all-closed', () => { /* tray application remains active until explicit quit */ })
