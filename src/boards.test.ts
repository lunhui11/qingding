import { expect, it } from 'vitest'
import { addWatch, searchBoards } from './boards'
it('searches board names and case-insensitive official codes', () => {
  const items = [{ kind: 'concept' as const, code: 'BK1660', name: '光纤概念' }]
  expect(searchBoards(items, '光纤')).toEqual(items)
  expect(searchBoards(items, ' bk1660 ')).toEqual(items)
  expect(searchBoards(items, '未知')).toEqual([])
})
it('restores without losing positions or persisting quotes', () => {
  const item = { market: 'SH' as const, code: '600084', name: '测试' }
  const member = { ...item, price: 1 }
  const hidden = { ...item, holdingLots: 10, costPrice: 3, hidden: true }
  expect(addWatch([hidden], member)).toEqual([{ ...hidden, hidden: false }])
  expect(addWatch([], member, 'g')).toEqual([{ ...item, groupId: 'g' }])
})
