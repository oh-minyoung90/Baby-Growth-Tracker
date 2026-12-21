import { birthDate, day, expect, labelDate, test } from './fixtures.ts'
import { replace, type Data } from './data.ts'
import { emptyBackup, exampleBackup } from '../../src/test/backupFixture.ts'

const count = 1001
const stamp = { created_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z' }
const row = () => ({ id: crypto.randomUUID(), ...stamp })
const numbered = (prefix: string, index: number) => `${prefix} ${String(index).padStart(4, '0')}`

function largeBackup(data: Data) {
  const backup = emptyBackup(data.owner)
  backup.data.children = [{ ...row(), nickname: '대량검증아기', birth_date: '2020-01-01' }]
  return backup
}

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

test('수면·키몸무게 1,001건 조회와 오래된 기록 열기 (PERF-01)', async ({ page, data }) => {
  const backup = largeBackup(data)
  backup.data.sleep_logs = Array.from({ length: count }, (_, index) => {
    const date = day(-index)
    return {
      ...row(),
      date,
      bed_time: null,
      wake_time: null,
      naps: [{ start: `${date}T13:00`, end: `${date}T14:00` }],
      memo: null,
    }
  })
  backup.data.body_measures = Array.from({ length: count }, (_, index) => ({
    ...row(),
    date: day(-index),
    height_cm: 75.2,
    weight_kg: 9.4,
    memo: numbered('대량검증 측정', index),
  }))
  await replace(data, backup)

  await page.goto('/sleep')
  const sleeps = page.getByRole('list', { name: '수면 기록' }).getByRole('listitem')
  await expect(sleeps).toHaveCount(count)
  await expect(sleeps.first()).toContainText(labelDate(day()))
  await expect(sleeps.last()).toContainText(labelDate(day(-1000)))
  await sleeps.last().getByRole('link').click()
  await expect(page.getByLabel('수면일', { exact: true })).toHaveValue(day(-1000))
  await expect(page.getByLabel('낮잠 1 시작')).toHaveValue('13:00')

  await page.goto('/growth/body')
  const oldest = page.getByRole('button', { name: /대량검증 측정 1000/ })
  await expect(oldest).toBeVisible()
  await expect(oldest).toContainText(labelDate(day(-1000)))
  await oldest.click()
  await expect(page.getByLabel('측정 날짜', { exact: true })).toHaveValue(day(-1000))
})

test('준비 목록 1,001건씩 홈 집계와 전체 목록 조회 (PERF-01)', async ({ page, data }) => {
  const backup = largeBackup(data)
  backup.data.preparation_tasks = Array.from({ length: count }, (_, index) => ({
    ...row(),
    name: numbered('대량검증 할 일', index),
    due_date: null,
    memo: null,
    url: null,
    completed: false,
  }))
  backup.data.shopping_items = Array.from({ length: count }, (_, index) => ({
    ...row(),
    name: numbered('대량검증 살 물건', index),
    category: 'etc',
    memo: null,
    url: null,
    is_frequent: false,
    status: 'pending',
  }))
  await replace(data, backup)

  await page.goto('/')
  await page.getByRole('link', { name: '준비 목록 보기, 할 일 1001개 · 살 물건 1001개' }).click()
  await expect(page.getByText('할 일 1001개', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('checkbox', { name: '대량검증 할 일 0000 완료', exact: true }),
  ).toBeVisible()
  await page.getByRole('link', { name: '사야 할 물건', exact: true }).click()
  await expect(page.getByText('구매할 물건 1001개', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('checkbox', { name: '대량검증 살 물건 0000 구매 완료', exact: true }),
  ).toBeVisible()
})

test('음식·먹은 횟수·레시피 1,001건을 모두 조회한다 (PERF-01)', async ({ page, data }) => {
  const backup = largeBackup(data)
  const sample = exampleBackup(data.owner).data
  for (let index = 0; index < count; index++) {
    const date = day(-index)
    const food = {
      ...sample.foods[0],
      ...row(),
      name: numbered('대량검증 음식', index),
      first_tried_date: date,
      manual_first_tried_date: null,
      manual_tried: false,
    }
    const meal = {
      ...sample.meal_entries[0],
      ...row(),
      date,
      eaten: true,
      intake: 'normal' as const,
      memo: null,
    }
    backup.data.foods.push(food)
    backup.data.meal_entries.push(meal)
    backup.data.meal_entry_foods.push({
      id: crypto.randomUUID(),
      food_id: food.id,
      food_name: food.name,
      meal_entry_id: meal.id,
      position: 0,
    })
    backup.data.recipes.push({
      ...row(),
      name: numbered('대량검증 레시피', index),
      servings: null,
      steps: [],
      note: null,
      photo_id: null,
    })
  }
  await replace(data, backup)

  await page.goto('/meals/foods?status=tried')
  await expect(page.getByRole('list', { name: '음식' }).getByRole('listitem')).toHaveCount(count)
  await expect(page.getByText('1번 먹음', { exact: true })).toHaveCount(count)
  await page.goto('/meals/recipes')
  await expect(page.getByRole('heading', { level: 2, name: /^대량검증 레시피/ })).toHaveCount(count)
  await page.getByRole('textbox', { name: '레시피 이름 검색' }).fill('대량검증 레시피 1000')
  await expect(page.getByRole('heading', { level: 2, name: /^대량검증 레시피/ })).toHaveCount(1)
  await expect(
    page.getByRole('heading', { name: '대량검증 레시피 1000', exact: true }),
  ).toBeVisible()
})
