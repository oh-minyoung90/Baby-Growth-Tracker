import { authenticate, day, expect, test } from './fixtures.ts'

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
