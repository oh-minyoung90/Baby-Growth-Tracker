import { describe, expect, it, vi } from 'vitest'
import { fetchAllRows, ROW_PAGE_SIZE } from './fetchAllRows'

const makeRows = (length: number, start = 0) =>
  Array.from({ length }, (_, index) => ({
    id: String(start + index).padStart(5, '0'),
  }))

type Page = { data: { id: string }[] | null; error: Error | null }

function mockPages(...pages: Page[]) {
  const cursors: string[] = []
  const order = vi.fn()
  const limit = vi.fn()
  const createQuery = vi.fn(() => {
    const page = pages.shift()
    if (!page) throw new Error('Unexpected page request')
    const query = Object.assign(Promise.resolve(page), {
      order: vi.fn(),
      limit: vi.fn(),
      gt: vi.fn(),
      abortSignal: vi.fn(),
    })
    query.order.mockImplementation((...args) => {
      order(...args)
      return query
    })
    query.limit.mockImplementation((count) => {
      limit(count)
      return query
    })
    query.gt.mockImplementation((key, cursor) => {
      expect(key).toBe('id')
      cursors.push(cursor)
      return query
    })
    query.abortSignal.mockReturnValue(query)
    return query
  })
  return { createQuery, cursors, order, limit }
}

describe('전체 목록 조회', () => {
  it.each([0, 1, ROW_PAGE_SIZE - 1])('작은 목록(%i건)은 한 번만 조회한다', async (size) => {
    const rows = makeRows(size)
    const { createQuery, order, limit } = mockPages({ data: rows, error: null })
    expect(await fetchAllRows(createQuery, 'id')).toEqual(rows)
    expect(createQuery).toHaveBeenCalledTimes(1)
    expect(order).toHaveBeenCalledWith('id', { ascending: true })
    expect(limit).toHaveBeenCalledWith(ROW_PAGE_SIZE)
  })

  it('정확히 1,000건이면 다음 빈 페이지까지 확인한다', async () => {
    const rows = makeRows(ROW_PAGE_SIZE)
    const { createQuery, cursors } = mockPages(
      { data: rows, error: null },
      { data: [], error: null },
    )
    expect(await fetchAllRows(createQuery, 'id')).toEqual(rows)
    expect(cursors).toEqual(['00999'])
  })

  it('2,000건을 넘어도 마지막 행까지 고유 ID를 이어 읽는다', async () => {
    const first = makeRows(ROW_PAGE_SIZE)
    const second = makeRows(ROW_PAGE_SIZE, ROW_PAGE_SIZE)
    const third = makeRows(1, ROW_PAGE_SIZE * 2)
    const { createQuery, cursors } = mockPages(
      { data: first, error: null },
      { data: second, error: null },
      { data: third, error: null },
    )
    expect(await fetchAllRows(createQuery, 'id')).toEqual([...first, ...second, ...third])
    expect(cursors).toEqual(['00999', '01999'])
  })

  it('다음 페이지 실패를 부분 목록의 성공으로 처리하지 않는다', async () => {
    const { createQuery } = mockPages(
      { data: makeRows(ROW_PAGE_SIZE), error: null },
      { data: null, error: new Error('network') },
    )
    await expect(fetchAllRows(createQuery, 'id')).rejects.toThrow('network')
  })

  it('취소된 요청은 다음 페이지를 읽지 않는다', async () => {
    const { createQuery } = mockPages({ data: makeRows(ROW_PAGE_SIZE), error: null })
    const controller = new AbortController()
    const pending = fetchAllRows(createQuery, 'id', controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(createQuery).toHaveBeenCalledTimes(1)
  })
})
