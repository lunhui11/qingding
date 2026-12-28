import type { Board, WatchItem } from './types'
import { secid } from './utils'

export function searchBoards(items: Board[], query: string) {
  const key = query.trim().toUpperCase()
  return items.filter(item => item.name.toUpperCase().includes(key) || item.code.includes(key))
}

export function addWatch(items: WatchItem[], { market, code, name }: WatchItem, groupId?: string) {
  const matches = (item: WatchItem) => secid(item) === secid({ market, code })
  return items.some(matches)
    ? items.map(item => matches(item) ? { ...item, hidden: false, name, groupId: groupId ?? item.groupId } : item)
    : [...items, { market, code, name, groupId }]
}
