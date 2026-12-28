import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { getJson } from './market'
import { boardDirectory, boardMembers, boardQuotes, page, parseBoards, parseDirectory, parseMembers } from './boards'
vi.mock('./market', () => ({ getJson: vi.fn() }))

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
    const all = await boardMembers('BK0477')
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
  await expect(fresh.boardMembers('BK0477')).rejects.toThrow('分页不完整')
})
