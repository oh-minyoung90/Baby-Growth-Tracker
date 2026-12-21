import type { Page } from '@playwright/test'
import { test, expect, day, exported } from './fixtures.ts'
import { exportedFamily } from './data.ts'

const save = (page: Page) => page.getByRole('button', { name: '저장', exact: true })
const add = (page: Page) => page.getByRole('button', { name: '추가하기', exact: true })
const saveError = '저장하지 못했어요. 인터넷 연결을 확인해 주세요'

/** 실제 dev DB에 저장하되 브라우저가 받은 응답만 끊는다. */
async function loseWriteResponse(page: Page, resource: string) {
  let writes = 0
  await page.route(`**/rest/v1/${resource}*`, async (route) => {
    if (!['POST', 'PATCH'].includes(route.request().method())) return route.continue()
    writes += 1
    if (writes > 1) return route.continue()
    const response = await route.fetch({ maxRetries: 0 })
    expect(response.ok()).toBe(true)
    await route.abort('failed')
  })
  return () => writes
}

test('ERR-03 할 일: 저장 지연 중 연속 클릭은 요청 한 번만 전송한다', async ({ page, data }) => {
  await page.goto('/preparation')
  await page.getByRole('link', { name: '할 일 추가', exact: true }).click()
  await page.getByLabel('해야 할 일', { exact: true }).fill('검증 연속 클릭')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let writes = 0
  await page.route('**/rest/v1/preparation_tasks*', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    writes += 1
    await gate
    await route.continue()
  })
  try {
    await add(page).dblclick()
    await expect.poll(() => writes).toBe(1)
    await expect(page.getByRole('button', { name: '저장하는 중…' })).toBeDisabled()
    await expect(page.getByLabel('해야 할 일', { exact: true })).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.getByText('할 일 1개', { exact: true })).toBeVisible()
  expect(writes).toBe(1)
  expect((await exported(data)).data.preparation_tasks).toHaveLength(1)
})

test('ERR-03 쇼핑: 저장된 응답과 확인 조회가 유실되어도 재시도 후 한 건만 남는다', async ({
  page,
  data,
}) => {
  await page.goto('/shopping')
  await page.getByRole('link', { name: '살 물건 추가', exact: true }).click()
  await page.getByLabel('물건 이름', { exact: true }).fill('검증 응답 유실 그림책')
  await page.getByLabel('메모 (선택)', { exact: true }).fill('유실되어도 유지할 메모')
  let writes = 0
  let blocked = true
  await page.route('**/rest/v1/shopping_items*', async (route) => {
    if (route.request().method() === 'POST') {
      writes += 1
      if (writes === 1) {
        const response = await route.fetch({ maxRetries: 0 })
        expect(response.ok()).toBe(true)
        return route.abort('failed')
      }
    }
    if (writes && blocked && route.request().method() === 'GET') return route.abort('failed')
    await route.continue()
  })
  await add(page).click()
  await expect(page.getByRole('alert')).toContainText(saveError, { timeout: 30_000 })
  await expect(page.getByLabel('물건 이름', { exact: true })).toHaveValue('검증 응답 유실 그림책')
  await expect(page.getByLabel('메모 (선택)', { exact: true })).toHaveValue(
    '유실되어도 유지할 메모',
  )
  expect((await exported(data)).data.shopping_items).toHaveLength(1)
  blocked = false
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.getByText('구매할 물건 1개', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('검증 응답 유실 그림책', { exact: true })).toBeVisible()
  expect(writes).toBe(1)
  expect((await exported(data)).data.shopping_items).toHaveLength(1)
})

test('ERR-04 할 일: 연결 끊김에서 저장 오류·입력 보존·재연결·재시도', async ({
  page,
  context,
  data,
}) => {
  await page.goto('/preparation')
  await page.getByRole('link', { name: '할 일 추가', exact: true }).click()
  await page.getByLabel('해야 할 일', { exact: true }).fill('검증 오프라인 할 일')
  await page.getByLabel('메모 (선택)', { exact: true }).fill('신청 일정 확인')
  await context.setOffline(true)
  try {
    await add(page).click()
    await expect(page.getByRole('alert')).toContainText(saveError)
    await expect(page.getByLabel('해야 할 일', { exact: true })).toHaveValue('검증 오프라인 할 일')
    await expect(page.getByLabel('메모 (선택)', { exact: true })).toHaveValue('신청 일정 확인')
    expect((await exported(data)).data.preparation_tasks).toHaveLength(0)
  } finally {
    await context.setOffline(false)
  }
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.getByText('할 일 1개', { exact: true })).toBeVisible()
  expect((await exported(data)).data.preparation_tasks).toHaveLength(1)
})

test('ERR-04 조회 실패 후 인터넷 연결을 복구해 목록을 불러온다', async ({ page, context }) => {
  await page.goto('/meals/week')
  await expect(page.getByLabel('주간 식단표')).toBeVisible()
  await context.setOffline(true)
  try {
    await page.getByRole('button', { name: '다음 주', exact: true }).click()
    await expect(
      page.getByText('정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요').first(),
    ).toBeVisible({ timeout: 30_000 })
  } finally {
    await context.setOffline(false)
  }
  await expect(page.getByLabel('주간 식단표')).toBeVisible({ timeout: 30_000 })
})

test('ERR-03 성장: 키·몸무게 생성 및 기존 발달 기록 저장 응답 유실 복구', async ({
  page,
  data,
}) => {
  await page.goto('/growth/body')
  await page.getByRole('button', { name: '측정 기록 추가', exact: true }).click()
  await page.getByLabel('키 (cm)', { exact: true }).fill('81.5')
  const bodyWrites = await loseWriteResponse(page, 'body_measures')
  await save(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(bodyWrites()).toBe(1)
  expect((await exported(data)).data.body_measures).toHaveLength(1)
  await page.goto('/milestones/new?type=word')
  await page.getByLabel('내용', { exact: true }).fill('검증 단어')
  const milestoneWrites = await loseWriteResponse(page, 'milestones')
  await save(page).click()
  await expect(page).toHaveURL(/\/growth\/timeline$/)
  const records = (await exported(data)).data.milestones
  expect(records).toHaveLength(1)
  expect(milestoneWrites()).toBe(1)
  await page.unroute('**/rest/v1/milestones*')
  await page.goto(`/milestones/${records[0].id}`)
  await page.getByLabel('내용', { exact: true }).fill('검증 수정 단어')
  const edits = await loseWriteResponse(page, 'milestones')
  await save(page).click()
  await expect(page).toHaveURL(/\/growth\/timeline$/)
  expect(edits()).toBe(1)
  expect((await exported(data)).data.milestones).toMatchObject([{ title: '검증 수정 단어' }])
})

test('ERR-03 홈 수면: 밤잠과 오늘 낮잠의 저장 응답 유실 뒤 두 날짜 모두 복구', async ({
  page,
  data,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: '어젯밤 수면 기록하기' }).click()
  await page.getByRole('button', { name: '기본 시간 설정', exact: true }).click()
  const defaults = page.getByRole('dialog', { name: '수면 기본 시간 설정' })
  await defaults.getByLabel('잠든 시간', { exact: true }).fill('22:30')
  await defaults.getByLabel('일어난 시간', { exact: true }).fill('08:00')
  await defaults.getByLabel('시작 시간', { exact: true }).fill('13:00')
  await defaults.getByLabel('종료 시간', { exact: true }).fill('14:30')
  await defaults.getByRole('button', { name: '기본 시간 저장' }).click()
  await page.getByRole('button', { name: '밤잠 기본시간 적용' }).click()
  await page.getByRole('button', { name: '낮잠 기본시간 적용' }).click()
  const writes = await loseWriteResponse(page, 'rpc/save_home_sleep')
  await save(page).click()
  await expect(page).toHaveURL('http://127.0.0.1:4173/')
  await page.reload()
  await expect(page.getByRole('region', { name: '오늘의 수면' })).toContainText('총 11시간')
  const logs = (await exportedFamily(data)).data.sleep_logs
  expect(logs).toHaveLength(2)
  expect(logs.find((log) => log.date === day(-1))?.bed_time).toContain('T22:30')
  expect(logs.find((log) => log.date === day())?.naps).toEqual([
    { start: `${day()}T13:00`, end: `${day()}T14:30` },
  ])
  expect(writes()).toBe(1)
})

test('ERR-03 식단: 저장 응답 유실 후 기록과 상태를 복구', async ({ page, data }) => {
  await page.goto(`/meals/week?record=new&date=${day()}&meal=breakfast`)
  await page.getByLabel('메뉴 직접 입력 (선택)', { exact: true }).fill('검증 응답 유실 메뉴')
  const writes = await loseWriteResponse(page, 'rpc/save_meal_for_child')
  await save(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(
    page.getByRole('button', { name: '아침 식단 수정: 검증 응답 유실 메뉴' }),
  ).toBeVisible()
  expect(writes()).toBe(1)
  expect((await exported(data)).data.meal_entries).toMatchObject([
    { menu_name: '검증 응답 유실 메뉴', eaten: true },
  ])
})

test('ERR-03 음식 추가: 응답이 유실되어도 기존 음식 한 건을 복구', async ({ page, data }) => {
  await page.goto('/meals/foods?status=not_tried')
  await page.getByRole('button', { name: '안 먹어 본 음식 추가', exact: true }).click()
  await page.getByLabel('이름', { exact: true }).fill('검증 응답 유실 사과')
  await page.getByRole('radio', { name: '과일', exact: true }).click()
  const writes = await loseWriteResponse(page, 'rpc/add_food_for_child')
  await save(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('검증 응답 유실 사과', { exact: true })).toBeVisible()
  expect(writes()).toBe(1)
  expect((await exported(data)).data.foods).toMatchObject([
    { name: '검증 응답 유실 사과', status: 'not_tried' },
  ])
})

test('ERR-03 레시피 추가: 응답 유실 후 재시도해도 한 건만 남는다', async ({ page, data }) => {
  await page.goto('/meals/recipes')
  await page.getByRole('button', { name: '레시피 추가', exact: true }).click()
  await page.getByLabel('레시피 이름', { exact: true }).fill('검증 응답 유실 죽')
  await page.getByLabel('재료 (선택)', { exact: true }).fill('쌀 20g\n물 200ml')
  const writes = await loseWriteResponse(page, 'rpc/save_recipe')
  await save(page).click()
  // 기존 레시피 편집기는 작성 중 ID를 고정하여 같은 레시피를 재저장한다.
  await expect(page.getByRole('alert')).toContainText('저장하지 못했어요')
  await expect(page.getByLabel('레시피 이름', { exact: true })).toHaveValue('검증 응답 유실 죽')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page).toHaveURL(/\/meals\/recipes$/)
  expect(writes()).toBe(2)
  expect((await exported(data)).data.recipes).toMatchObject([{ name: '검증 응답 유실 죽' }])
})
