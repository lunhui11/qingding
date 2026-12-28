import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { AppState, Board } from '../types'
import Boards from './Boards'

const saved: Board[] = [
  { code: 'BK1592', name: '通信线缆及配套', kind: 'industry' },
  { code: 'BK0477', name: '酿酒概念', kind: 'concept' }
]

function render(boards: Board[], detail?: Board) {
  const state = { boards, settings: { refreshMs: 1000, paused: false } } as AppState
  return renderToStaticMarkup(<Boards state={state} detail={detail} visible={false} revision={0}
    onOpen={vi.fn()} onBack={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} onSearch={vi.fn()}/>)
}

it('shows just the selected stock page and add action without boards', () => {
  const html = render([])
  expect(html.replace(/<[^>]+>/g, '')).toBe('自选个股＋ 板块')
  expect(html).toContain('aria-current="page">自选个股')
})

it('keeps saved order after stocks and marks only the open board on its detail page', () => {
  const html = render(saved, saved[1])
  const nav = html.split('</nav>')[0]
  expect(nav.replace(/<[^>]+>/g, '')).toBe('自选个股通信线缆及配套…酿酒概念…＋ 板块')
  expect(nav.match(/aria-current="page"/g)).toHaveLength(1)
  expect(nav).toMatch(/aria-current="page"[^>]*>酿酒概念/)
  expect(html).toContain('aria-label="板块详情"')
  expect(html).toContain('返回自选 (Esc)')
  expect(render(saved)).not.toContain('板块详情')
})
