import { birthDate, day, expect, test } from './fixtures.ts'

test('발달 누적 기록 1,001건과 가장 오래된 기록을 확인한다 (PERF-01)', async ({ page, data }) => {
  const db = data.client
  const child = (await db.from('children').select('id').single().throwOnError()).data.id
  const records = Array.from({ length: 1001 }, (_, index) => ({
    child_id: child,
    type: 'word',
    date: index === 0 ? birthDate : day(-1),
    title: `대량검증 단어 ${String(index).padStart(4, '0')}`,
  }))
  for (let offset = 0; offset < records.length; offset += 250) {
    await db
      .from('milestones')
      .insert(records.slice(offset, offset + 250))
      .throwOnError()
  }

  const stored = await db
    .from('milestones')
    .select('id', { count: 'exact', head: true })
    .eq('child_id', child)
    .throwOnError()
  expect(stored.count).toBe(1001)

  await page.goto('/growth/timeline')
  const count = page
    .getByRole('group', { name: '유형별 개수' })
    .getByRole('button', { name: /^단어 \d+개$/ })
  await expect(count).toBeVisible()
  expect.soft(await count.getAttribute('aria-label')).toBe('단어 1001개')
  expect.soft(await page.getByText(records[0].title, { exact: true }).count()).toBe(1)
})
