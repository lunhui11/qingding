import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { getJson } from './market'
import { boardDirectory, boardMembers, boardQuotes, page, parseBoards, parseDirectory, parseMembers } from './boards'
vi.mock('electron', () => ({ net: {}, session: {} }))
vi.mock('./market', async importOriginal => ({ ...await importOriginal<typeof import('./market')>(), getJson: vi.fn() }))

const fixture = (name: string) => JSON.parse(readFileSync(`electron/fixtures/${name}.json`, 'utf8'))
const members = page(fixture('members'))
const boards = page(fixture('boards'))
const concepts = page(fixture('concepts'))
describe('Eastmoney board snapshots', () => {
  it('cross-checks counts and leader against the full constituent response', () => {
    const stocks = parseMembers([...members.rows].reverse(), members.total)
    const board = parseBoards(boards.rows)[1]
    expect(board).toMatchObject({ name: '酿酒概念', code: 'BK0477', changePercent: -0.74, mainNetInflow: -58656624,
      leader: stocks[0].name, rising: stocks.filter(s => s.changePercent! > 0).length,
      falling: stocks.filter(s => s.changePercent! < 0).length, timestamp: 1798427484000 })
    expect(stocks).toHaveLength(38)
    expect(stocks[0]).toMatchObject({ market: 'SH', code: '600084', price: 3.65, changePercent: 2.24, mainNetInflow: -697295 })
    expect(stocks.at(-1)?.changePercent).toBe(-4.28)
  })
  it('rejects invalid snapshots, duplicate pages and missing timestamps', () => {
    expect(() => page({ rc: 1, data: null })).toThrow()
    expect(() => parseMembers([members.rows[0], members.rows[0]], 2)).toThrow()
    expect(parseBoards([{ ...boards.rows[0], f124: '-' }])).toEqual([])
    expect(parseMembers([{ ...members.rows[0], f3: '-', f2: '-', f62: '-' }, members.rows[1]], 2)[1])
      .toMatchObject({ changePercent: null, price: null, mainNetInflow: null })
  })
  it('validates BK codes and requests both categories', async () => {
    expect(parseDirectory(concepts.rows, 'concept')[0]).toEqual({ name: '光纤概念', code: 'BK1660', kind: 'concept' })
    await expect(boardMembers('BK0477&fs=x')).rejects.toThrow()
    await expect(boardQuotes(['600519'])).rejects.toThrow()
    const mock = vi.mocked(getJson)
    mock.mockImplementation(async url => {
      if (url.includes('fs=m:90+t:2')) return { rc: 0, data: { total: 1, diff: [boards.rows[0]] } }
      if (url.includes('fs=m:90+t:3')) return { rc: 0, data: { total: 101, diff: url.includes('pn=2') ? [boards.rows[1]] : concepts.rows } }
      throw Error(url)
    })
    const [a,b] = await Promise.all([boardDirectory(), boardDirectory()])
    expect(a).toEqual(b)
    expect(a.incomplete).toBe(false)
    expect(a.items).toHaveLength(102)
    expect(mock).toHaveBeenCalledTimes(3)
  })
  it('retrieves and globally sorts more than one page, including missing quotes', async () => {
    const extra = Array.from({ length: 100 }, (_, i) => ({ ...members.rows[0], f12: String(100000+i), f3: '-' }))
    vi.mocked(getJson).mockImplementation(async url => ({ rc: 0, data: { total: 138, diff: url.includes('pn=2') ? members.rows : extra } }))
    const { items: all } = await boardMembers('BK0477')
    expect(all.length).toBe(138)
    expect(all[0].code).toBe('600084')
    expect(all[137].changePercent).toBeNull()
  })
})

it('reports partial directories and rejects incomplete member lists when later pages fail', async () => {
  vi.resetModules()
  const fresh = await import('./boards')
  const transport = await import('./market')
  vi.mocked(transport.getJson).mockImplementation(async url => {
    if (url.includes('pn=1') && !url.includes('t:2')) return fixture('concepts')
    throw Error('offline')
  })
  const directory = await fresh.boardDirectory()
  expect(directory.incomplete).toBe(true)
  expect(directory.items.length).toBe(100)
  await expect(fresh.boardMembers('BK0477')).rejects.toThrow('网络连接失败')
})

it('uses code order, tolerates changing totals and reports duplicate boundary rows', async () => {
  const first = Array.from({ length: 100 }, (_, i) => ({ ...members.rows[0], f12: String(601000 + i) }))
  const mock = vi.mocked(getJson).mockReset()
  mock.mockResolvedValueOnce({ rc: 0, data: { total: 102, diff: first } })
    .mockResolvedValueOnce({ rc: 0, data: { total: 103, diff: [first[99], ...members.rows.slice(0, 2)] } })
  const result = await boardMembers('BK0710')
  expect(mock.mock.calls.every(([url]) => url.includes('fid=f12&'))).toBe(true)
  expect(result.total).toBe(103)
  expect(result.items).toHaveLength(102)
  expect(() => parseMembers(first, 106)).toThrow('数据不完整')
})

it('retries only the failed page and labels delayed quotes', async () => {
  const first = Array.from({ length: 100 }, (_, i) => ({ ...members.rows[0], f12: String(100000 + i) }))
  const mock = vi.mocked(getJson).mockReset()
  mock.mockResolvedValueOnce({ rc: 0, data: { total: 101, diff: first } })
    .mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce(null).mockRejectedValueOnce(Error('HTTP 502'))
    .mockResolvedValueOnce({ rc: 0, data: { total: 101, diff: [members.rows[0]] } })
  const result = await boardMembers('BK0710')
  expect(result.delayed).toBe(true)
  expect(result.items).toHaveLength(101)
  expect(mock.mock.calls.map(([url]) => new URL(url).searchParams.get('pn'))).toEqual(['1','2','2','2','2'])
})

it('distinguishes Beijing shares on the shared market route from Shenzhen and Shanghai', () => {
  const rows = [[0,'920185'], [0,'000001'], [1,'900901']].map(([f13,f12]) => ({ f13, f12, f14: '测试' }))
  expect(parseMembers(rows, 3).map(item => item.market)).toEqual(['BJ', 'SZ', 'SH'])
})
