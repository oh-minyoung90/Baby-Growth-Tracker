/** Supabase의 한 요청당 최대 행 수. supabase/config.toml의 max_rows와 일치한다. */
export const ROW_PAGE_SIZE = 1000

type PageQuery<Row> = PromiseLike<{ data: Row[] | null; error: unknown }> & {
  order(column: string, options?: { ascending?: boolean }): PageQuery<Row>
  limit(count: number): PageQuery<Row>
  gt(column: string, value: string): PageQuery<Row>
  abortSignal(signal: AbortSignal): PageQuery<Row>
}

/**
 * 변경되지 않는 고유 ID를 기준으로 전체 행을 읽는다.
 * 페이지 사이에 앞쪽 행이 삭제돼도 offset이 당겨지지 않는다.
 * 호출부에서 원래 화면의 정렬을 적용하고, 모든 페이지가 성공한 뒤 목록을 반환한다.
 */
export async function fetchAllRows<Key extends string, Row extends Record<Key, string>>(
  createQuery: () => PageQuery<Row>,
  key: Key,
  signal?: AbortSignal,
): Promise<Row[]> {
  const rows: Row[] = []
  let cursor: string | undefined

  for (;;) {
    signal?.throwIfAborted()
    let query = createQuery().order(key, { ascending: true }).limit(ROW_PAGE_SIZE)
    if (cursor !== undefined) query = query.gt(key, cursor)
    if (signal) query = query.abortSignal(signal)

    const { data, error } = await query
    signal?.throwIfAborted()
    if (error) throw error
    if (!data) throw new Error('목록을 불러오지 못했어요')

    rows.push(...data)
    if (data.length < ROW_PAGE_SIZE) return rows

    const next = data[data.length - 1][key]
    if (cursor !== undefined && next <= cursor) throw new Error('다음 목록을 불러오지 못했어요')
    cursor = next
  }
}
