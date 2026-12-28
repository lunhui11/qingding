import { contextBridge, ipcRenderer } from 'electron'
import type { AppState, SectorRankItem, WatchItem } from './types'

contextBridge.exposeInMainWorld('marketFloat', {
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (patch: Partial<AppState>) => ipcRenderer.invoke('state:save', patch),
  fetchQuotes: (items: WatchItem[]) => ipcRenderer.invoke('market:quotes', items),
  fetchDetail: (item: WatchItem, scope = 'full', largeOrderThreshold = 200000) => ipcRenderer.invoke('market:detail', item, scope, largeOrderThreshold),
  fetchHotRank: () => ipcRenderer.invoke('market:hot-rank'),
  boardDirectory: () => ipcRenderer.invoke("boards:directory"),
  boardQuotes: (codes: string[]) => ipcRenderer.invoke("boards:quotes", codes),
  boardMembers: (code: string) => ipcRenderer.invoke("boards:members", code),
  setPinned: (value: boolean) => ipcRenderer.invoke("window:pinned", value),
  fetchSectorRank: () => ipcRenderer.invoke('market:sector-rank'),
  fetchSectorStocks: (sector: SectorRankItem) => ipcRenderer.invoke('market:sector-stocks', sector),
  searchStocks: (query: string) => ipcRenderer.invoke('market:search', query),
  toggleDecoy: () => ipcRenderer.invoke('window:toggle-decoy'),
  setDecoy: (value: boolean) => ipcRenderer.invoke('window:set-decoy', value),
  setWindowOpacity: (value: number) => ipcRenderer.invoke('window:opacity', value),
  setWindowLocked: (value: boolean) => ipcRenderer.invoke('window:locked', value),
  setAutoHideEdge: (value: boolean) => ipcRenderer.invoke('window:auto-hide-edge', value),
  exportConfig: () => ipcRenderer.invoke('config:export'),
  importConfig: () => ipcRenderer.invoke('config:import'),
  updateShortcut: (tickerValue: string, notesValue: string, hideValue: string) => ipcRenderer.invoke('shortcut:update', tickerValue, notesValue, hideValue),
  shortcutStatus: () => ipcRenderer.invoke('shortcut:status'),
  setLaunchAtLogin: (value: boolean) => ipcRenderer.invoke('app:launch-at-login', value),
  notify: (title: string, body: string) => ipcRenderer.invoke('notify', title, body),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onDecoyChanged: (callback: (value: boolean) => void) => {
    const listener = (_: unknown, value: boolean) => callback(value)
    ipcRenderer.on('decoy:changed', listener)
    return () => ipcRenderer.removeListener('decoy:changed', listener)
  }
})
