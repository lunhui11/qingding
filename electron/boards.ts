import { getJson } from './market'
import type { Board, BoardQuote, Directory, Member } from './types'

type Row = Record<string, unknown>
const fields = 'f12,f13,f14,f2,f3,f62,f104,f105,f128,f124'
const numeric = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
const time = (v: unknown) => typeof v === 'number' && v > 0 && v < 1e10 ? v * 1000 : null
export const isBoard = (code: unknown): code is string => typeof code === 'string' && /^BK\d{4,8}$/.test(code)

export function page(json: any): { rows: Row[]; total: number } {
  const { total, diff } = json?.data ?? {}
  if (json?.rc !== 0 || !Number.isSafeInteger(total) || total < 1 || !diff || typeof diff !== 'object') throw Error('板块接口异常')
  const rows = Object.values(diff)
  if (!rows.length || rows.some(row => !row || typeof row !== 'object')) throw Error('板块数据缺失')
  return { rows: rows as Row[], total }
}

async function request(path: string) {
  // The two quote hosts can fail independently. Validate the payload before accepting it.
  for (const host of ['push2', '80.push2']) {
    try {
      return page(await getJson(`https://${host}.eastmoney.com/api/qt/${path}&fields=${fields}`, 3000))
    } catch (error) {
      if (host === '80.push2') throw error
    }
  }
  throw Error('板块请求失败')
}

async function pages(fs: string, allowPartial = false) {
  const fetchPage = (pn: number) => request(`clist/get?pn=${pn}&pz=100&po=1&np=1&fltt=2&invt=2&fid=f3&fs=${fs}`)
  const first = await fetchPage(1)
  const rows = [...first.rows]
  // Bound concurrency and reject an inconsistent snapshot across moving pages.
  const count = Math.ceil(first.total / 100)
  for (let pn = 2; pn <= count; pn += 2) {
    const batch = [fetchPage(pn)]
    if (pn < count) batch.push(fetchPage(pn + 1))
    let failed = false
    for (const next of await Promise.allSettled(batch)) {
      if (next.status === 'rejected' || next.value.total !== first.total) failed = true
      else rows.push(...next.value.rows)
    }
    if (failed) {
      if (!allowPartial) throw Error('成分股分页不完整')
      break
    }
  }
  return { rows, total: first.total }
}

export function parseDirectory(rows: Row[], kind: Board['kind']): Board[] {
  return rows.flatMap(({ f12, f13, f14 }) => isBoard(f12) && f13 === 90 && typeof f14 === 'string' && f14
    ? [{ code: f12, name: f14, kind }] : [])
}

let cached: { expires: number; value: Directory } | undefined
let pending: Promise<Directory> | undefined
export async function boardDirectory(): Promise<Directory> {
  if (cached && cached.expires > Date.now()) return cached.value
  if (pending) return pending
  pending = (async () => {
    const parts = await Promise.allSettled((['concept', 'industry'] as const).map(async kind => {
      const { rows, total } = await pages(kind === 'concept' ? 'm:90+t:3' : 'm:90+t:2', true)
      const items = parseDirectory(rows, kind)
      return { items, total }
    }))
    const items = new Map<string, Board>()
    let incomplete = false
    for (const part of parts) {
      if (part.status === 'rejected') { incomplete = true; continue }
      const before = items.size
      for (const item of part.value.items) items.set(item.code, item)
      if (items.size - before !== part.value.total) incomplete = true
    }
    const value = { items: [...items.values()], incomplete }
    if (!incomplete) cached = { expires: Date.now() + 1800000, value }
    return value
  })()
  try { return await pending } finally { pending = undefined }
}

export function parseBoards(rows: Row[]): BoardQuote[] {
  return rows.flatMap(row => {
    const timestamp = time(row.f124)
    if (!isBoard(row.f12) || row.f13 !== 90 || typeof row.f14 !== 'string' || !timestamp || numeric(row.f3) == null) return []
    return [{ code: row.f12, name: row.f14, changePercent: numeric(row.f3), mainNetInflow: numeric(row.f62),
      rising: numeric(row.f104), falling: numeric(row.f105), timestamp,
      leader: typeof row.f128 === 'string' && row.f128 !== '-' ? row.f128 : null }]
  })
}

export async function boardQuotes(codes: string[]) {
  if (!Array.isArray(codes) || !codes.length || codes.length > 100 || !codes.every(isBoard)) throw Error('板块代码无效')
  const ids = codes.map(code => '90.' + code).join(',')
  return parseBoards((await request('ulist.np/get?fltt=2&invt=2&secids=' + ids)).rows).filter(item => codes.includes(item.code))
}

export function parseMembers(rows: Row[], total: number): Member[] {
  const members = new Map<string, Member>()
  for (const row of rows) {
    if ((row.f13 !== 0 && row.f13 !== 1) || typeof row.f12 !== 'string' || !/^\d{6}$/.test(row.f12)
      || typeof row.f14 !== 'string' || !row.f14) continue
    members.set(row.f13 + '.' + row.f12, { market: row.f13 === 1 ? 'SH' : 'SZ', code: row.f12, name: row.f14,
      price: numeric(row.f2), changePercent: numeric(row.f3), mainNetInflow: numeric(row.f62), timestamp: time(row.f124) })
  }
  if (!members.size || members.size !== total) throw Error('成分股分页不完整')
  return [...members.values()].sort((a, b) => (b.changePercent ?? -Infinity) - (a.changePercent ?? -Infinity))
}

export async function boardMembers(code: string) {
  if (!isBoard(code)) throw Error('板块代码无效')
  const { rows, total } = await pages('b:' + code)
  return parseMembers(rows, total)
}
