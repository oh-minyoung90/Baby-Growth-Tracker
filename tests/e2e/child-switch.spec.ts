import { authenticate, day, expect, test } from './fixtures.ts'
import { login } from './data.ts'

test('둘째를 추가하고 전환하면 각 기기의 홈과 성장 기록은 선택한 아이를 따른다', async ({
  page,
  browser,
  data,
}) => {
  const original = await data.client.from('children').select('id').single().throwOnError()
  const firstId = original.data.id
  await data.client
    .from('milestones')
    .insert({ child_id: firstId, date: day(), type: 'word', title: '첫째 기록' })
    .throwOnError()
  const other = await browser.newContext()
  try {
    await authenticate(other, data)
    const otherPage = await other.newPage()
    await otherPage.goto('http://127.0.0.1:4173/')
    await expect(otherPage.getByText('첫째 기록')).toBeVisible()
    await page.goto('/')
    await page.getByRole('button', { name: '자동검증아기, 아이 선택' }).click()
    await page.getByRole('button', { name: '아이 추가' }).click()
    const form = page.getByRole('dialog', { name: '아이 추가' })
    await form.getByLabel('이름 또는 별명').fill('둘째검증')
    await form.getByLabel('생년월일').fill('2026-03-02')
    await form.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page.getByRole('button', { name: '둘째검증, 아이 선택' })).toBeVisible()
    await expect(page.getByText('오늘 성장 기록하기')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: '둘째검증, 아이 선택' })).toBeVisible()
    await otherPage.reload()
    await expect(otherPage.getByText('첫째 기록')).toBeVisible()
    await page.getByRole('button', { name: '둘째검증, 아이 선택' }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /자동검증아기/ })
      .click()
    await expect(page.getByText('첫째 기록')).toBeVisible()
  } finally {
    await other.close()
    // Only the profile created by this test and its default foods are temporary.
    const rows = await data.client
      .from('children')
      .select('id')
      .eq('nickname', '둘째검증')
      .neq('id', firstId)
      .throwOnError()
    for (const child of rows.data) {
      await data.client.from('foods').delete().eq('child_id', child.id).throwOnError()
      await data.client.from('children').delete().eq('id', child.id).throwOnError()
    }
  }
})

test('공유 레시피와 준비 항목은 두 아이에게 보이고 음식 주의와 먹음은 아이별로 구분한다', async ({
  page,
  data,
}) => {
  const db = data.client
  const first = (await db.from('children').select('id').single().throwOnError()).data.id
  const second = crypto.randomUUID()
  const recipe = crypto.randomUUID()
  await db
    .rpc('register_sibling', {
      p_existing_child: first,
      p_id: second,
      p_nickname: '형제검증',
      p_birth_date: '2026-01-10',
    })
    .throwOnError()
  try {
    const rice = (
      await db
        .rpc('add_food_for_child', { p_child_id: first, name: '쌀', food_group: 'grain' })
        .throwOnError()
    ).data
    const siblingRice = (
      await db
        .from('foods')
        .select('id')
        .eq('child_id', second)
        .eq('name', '쌀')
        .single()
        .throwOnError()
    ).data
    await db
      .rpc('set_food_caution', { food_id: siblingRice.id, reaction_date: day(), today: day() })
      .throwOnError()
    await db
      .rpc('save_recipe', {
        id: recipe,
        name: '가족 쌀죽',
        create_new: true,
        ingredients: [{ food_id: rice.id, name: '불린 쌀', amount: '30g' }],
        steps: [],
      })
      .throwOnError()
    const recipes = [{ recipe_id: recipe }]
    await db
      .rpc('save_meal_for_child', {
        p_child_id: first,
        date: day(),
        meal_type: 'breakfast',
        eaten: true,
        foods: [{ food_id: rice.id }],
        recipes,
      })
      .throwOnError()
    await db
      .rpc('save_meal_for_child', {
        p_child_id: second,
        date: day(),
        meal_type: 'breakfast',
        eaten: true,
        recipes,
      })
      .throwOnError()
    const counts = async (id: string) =>
      (await db.rpc('food_meal_counts_for_child', { p_child_id: id }).throwOnError()).data
    expect(await counts(first)).toContainEqual({ food_id: rice.id, eaten_count: 1 })
    expect(await counts(second)).toEqual([])
    await db.from('preparation_tasks').insert({ name: '가족 도서관 등록' }).throwOnError()
    await db.from('shopping_items').insert({ name: '가족 장화' }).throwOnError()
    await page.goto('/growth/timeline?types=food')
    await expect(page.getByRole('link', { name: /쌀/ })).toBeVisible()
    await page.goto('/meals/recipes')
    await expect(page.getByRole('heading', { name: '가족 쌀죽' })).toBeVisible()
    await expect(page.getByText('주의: 쌀')).toHaveCount(0)
    await page.goto('/preparation')
    await expect(page.getByText('가족 도서관 등록', { exact: true })).toBeVisible()
    await page.goto('/shopping')
    await expect(page.getByText('가족 장화', { exact: true })).toBeVisible()
    await page.goto('/')
    await page.getByRole('button', { name: '자동검증아기, 아이 선택' }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /형제검증/ })
      .click()
    await expect(page.getByRole('button', { name: '형제검증, 아이 선택' })).toBeVisible()
    await page.goto('/preparation')
    await expect(page.getByText('가족 도서관 등록', { exact: true })).toBeVisible()
    await page.goto('/shopping')
    await expect(page.getByText('가족 장화', { exact: true })).toBeVisible()
    await page.goto('/meals/recipes')
    await expect(page.getByText('주의: 쌀')).toBeVisible()
    await page.getByRole('button', { name: '재료 필터', exact: true }).click()
    await page.getByRole('button', { name: '쌀', exact: true }).click()
    await page.getByRole('link', { name: /가족 쌀죽/ }).click()
    await expect(page.getByText('주의', { exact: true })).toBeVisible()
    await page.goto(`/meals/week?record=new&date=${day()}&meal=lunch`)
    await page.getByRole('searchbox', { name: '식단에 넣을 레시피 검색' }).fill('가족 쌀죽')
    await page
      .getByRole('list', { name: '레시피 검색 결과' })
      .getByRole('button', { name: /가족 쌀죽/ })
      .click()
    await page.getByRole('button', { name: '저장', exact: true }).click()
    await expect(page.getByRole('alertdialog')).toContainText('쌀')
    await page.getByRole('alertdialog').getByRole('button', { name: '취소', exact: true }).click()
    await page.goto('/growth/timeline?types=food')
    await expect(
      page
        .getByText('아직 기록이 없어요', { exact: true })
        .or(page.getByText('조건에 맞는 기록이 없어요', { exact: true })),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: /쌀/ })).toHaveCount(0)
  } finally {
    const meals = await db.from('meal_entries').select('id').eq('child_id', second).throwOnError()
    for (const meal of meals.data) await db.rpc('delete_meal_entry', { id: meal.id }).throwOnError()
    await db.from('foods').delete().eq('child_id', second).throwOnError()
    await db.from('children').delete().eq('id', second).throwOnError()
  }
})

test('두 기기의 형제 식단·수면은 각각 저장되고 같은 기록의 후속 수정은 확인이 필요하다', async ({
  page,
  browser,
  data,
}) => {
  const db = data.client
  const first = (await db.from('children').select('id').single().throwOnError()).data.id
  const second = crypto.randomUUID()
  const other = await browser.newContext({ timezoneId: 'Asia/Seoul' })
  const save = (target: typeof page) =>
    target.getByRole('button', { name: '저장', exact: true }).click()
  const choose = async (target: typeof page, from: string, to: string) => {
    await target.goto('http://127.0.0.1:4173/')
    await target.getByRole('button', { name: from + ', 아이 선택' }).click()
    await target
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(to) })
      .click()
    await expect(target.getByRole('button', { name: to + ', 아이 선택' })).toBeVisible()
  }
  await db
    .rpc('register_sibling', {
      p_existing_child: first,
      p_id: second,
      p_nickname: '형제동시저장',
      p_birth_date: '2026-01-10',
    })
    .throwOnError()
  const otherSession = await login()
  try {
    await authenticate(other, otherSession)
    const secondPage = await other.newPage()
    await choose(secondPage, '자동검증아기', '형제동시저장')
    await page.goto('/')
    await expect(page.getByRole('button', { name: '자동검증아기, 아이 선택' })).toBeVisible()
    await secondPage.reload()
    await expect(secondPage.getByRole('button', { name: '형제동시저장, 아이 선택' })).toBeVisible()
    const edits = [page, secondPage]
    await Promise.all(
      edits.map(async (target, i) => {
        await target.goto(
          `http://127.0.0.1:4173/meals/week?record=new&date=${day()}&meal=breakfast`,
        )
        await target.getByLabel('메뉴 직접 입력 (선택)', { exact: true }).fill(`아이 ${i + 1} 아침`)
        await save(target)
        await expect(target.getByRole('dialog', { name: '식단 기록' })).toHaveCount(0)
        await target.goto(`http://127.0.0.1:4173/sleep/new?date=${day(-1)}`)
        await target.getByLabel('잠든 시간', { exact: true }).fill(i === 0 ? '21:00' : '22:00')
        await target.getByLabel('일어난 시간', { exact: true }).fill('07:00')
        await target.getByLabel('메모', { exact: true }).fill(`아이 ${i + 1} 밤잠`)
        await save(target)
        await expect(target).toHaveURL(/\/sleep$/)
      }),
    )
    const meals = (
      await db.from('meal_entries').select('id,child_id,menu_name').eq('date', day()).throwOnError()
    ).data
    const logs = (
      await db.from('sleep_logs').select('id,child_id,memo').eq('date', day(-1)).throwOnError()
    ).data
    expect(meals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ child_id: first, menu_name: '아이 1 아침' }),
        expect.objectContaining({ child_id: second, menu_name: '아이 2 아침' }),
      ]),
    )
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ child_id: first, memo: '아이 1 밤잠' }),
        expect.objectContaining({ child_id: second, memo: '아이 2 밤잠' }),
      ]),
    )
    await choose(secondPage, '형제동시저장', '자동검증아기')
    const mealId = meals.find((item) => item.child_id === first)!.id
    const logId = logs.find((item) => item.child_id === first)!.id
    for (const path of [`/meals/week?record=${mealId}`, `/sleep/${logId}`]) {
      const sleep = path.startsWith('/sleep')
      const before = sleep
        ? (await db.from('sleep_logs').select('updated_at').eq('id', logId).single().throwOnError())
            .data.updated_at
        : undefined
      await Promise.all(edits.map((target) => target.goto('http://127.0.0.1:4173' + path)))
      const memo = (target: typeof page) => target.getByLabel('메모', { exact: true })
      await memo(page).fill('먼저 저장한 메모')
      await memo(secondPage).fill('아직 저장하지 않은 메모')
      await save(page)
      if (path.startsWith('/meals'))
        await expect(page.getByRole('dialog', { name: '식단 수정' })).toHaveCount(0)
      else await expect(page).toHaveURL(/\/sleep$/)
      if (sleep) {
        const firstSave = (
          await db
            .from('sleep_logs')
            .select('updated_at,memo')
            .eq('id', logId)
            .single()
            .throwOnError()
        ).data
        expect(firstSave.memo).toBe('먼저 저장한 메모')
        expect(firstSave.updated_at).not.toBe(before)
        const request = secondPage.waitForRequest(
          (req) =>
            req.method() === 'PATCH' && new URL(req.url()).pathname === '/rest/v1/sleep_logs',
        )
        await save(secondPage)
        expect(new URL((await request).url()).searchParams.get('updated_at')).toBe('eq.' + before)
      } else await save(secondPage)
      await expect(secondPage.getByText(/다른 기기에서 이 기록을 변경했어요/)).toBeVisible()
      await expect(memo(secondPage)).toHaveValue('아직 저장하지 않은 메모')
      await secondPage.getByRole('button', { name: '최신 기록 불러오기' }).click()
      await secondPage
        .getByRole('alertdialog')
        .getByRole('button', { name: '불러오기', exact: true })
        .click()
      await expect(memo(secondPage)).toHaveValue('먼저 저장한 메모')
    }
  } finally {
    await other.close()
    await otherSession.client.auth.signOut({ scope: 'local' })
    const meals = await db.from('meal_entries').select('id').eq('child_id', second).throwOnError()
    for (const meal of meals.data) await db.rpc('delete_meal_entry', { id: meal.id }).throwOnError()
    await db.from('sleep_logs').delete().eq('child_id', second).throwOnError()
    await db.from('foods').delete().eq('child_id', second).throwOnError()
    await db.from('children').delete().eq('id', second).throwOnError()
  }
})
