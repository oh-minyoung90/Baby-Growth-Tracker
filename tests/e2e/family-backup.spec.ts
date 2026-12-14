import { isDeepStrictEqual } from 'node:util'
import { readFile } from 'node:fs/promises'
import { exported, exportedFamily } from './data.ts'
import { day, expect, test } from './fixtures.ts'

test('다자녀 백업에 아이별 기록과 공용 목록이 남고 한 자녀 파일은 형제 데이터를 보존한다', async ({
  page,
  data,
}) => {
  const legacy = await exported(data)
  const first = legacy.data.children[0].id
  const second = crypto.randomUUID()
  await data.client
    .rpc('register_sibling', {
      p_existing_child: first,
      p_id: second,
      p_nickname: '백업검증 둘째',
      p_birth_date: '2026-03-02',
    })
    .throwOnError()
  const recipe = crypto.randomUUID()
  await data.client
    .rpc('save_recipe', {
      id: recipe,
      name: '가족 공용 레시피',
      ingredients: [],
      steps: [],
      create_new: true,
    })
    .throwOnError()
  for (const [child, memo] of [
    [first, '첫째 아침'],
    [second, '둘째 아침'],
  ]) {
    await data.client
      .rpc('save_meal_for_child', {
        p_child_id: child,
        date: day(),
        meal_type: 'breakfast',
        memo,
        recipes: [{ recipe_id: recipe }],
      })
      .throwOnError()
  }
  await data.client.from('preparation_tasks').insert({ name: '도서관 등록' }).throwOnError()
  await data.client
    .from('sleep_logs')
    .insert([
      { child_id: first, date: day(-1), bed_time: `${day(-1)}T21:00`, memo: '첫째 수면' },
      { child_id: second, date: day(-1), bed_time: `${day(-1)}T22:00`, memo: '둘째 수면' },
    ])
    .throwOnError()

  await page.goto('/settings')
  const backup = page.getByRole('region', { name: '데이터 백업' })
  const waiting = page.waitForEvent('download')
  await backup.getByRole('button', { name: '데이터 내보내기' }).click()
  const download = await waiting
  const payload = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(payload.schema_version).toBe(4)
  expect(isDeepStrictEqual(payload.data, (await exportedFamily(data)).data)).toBe(true)
  expect(payload.data.meal_entries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ child_id: first, memo: '첫째 아침' }),
      expect.objectContaining({ child_id: second, memo: '둘째 아침' }),
    ]),
  )

  const chooseFile = async (value: object) =>
    backup.getByLabel('가져올 백업 파일').setInputFiles({
      name: 'family.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    })
  const restore = async () => {
    await backup.getByRole('button', { name: '이 백업으로 가져오기' }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: '전체 바꾸고 가져오기' })
      .click()
  }
  await chooseFile(legacy)
  await restore()
  await expect(backup.getByRole('alert')).toContainText('여러 아이가 등록된 계정에는')
  expect(isDeepStrictEqual(payload.data, (await exportedFamily(data)).data)).toBe(true)

  await chooseFile(payload)
  const children = backup.getByRole('list', { name: '가져올 아이' })
  await expect(children.getByText('자동검증아기')).toBeVisible()
  await expect(children.getByText('백업검증 둘째')).toBeVisible()
  await data.client.from('preparation_tasks').delete().eq('name', '도서관 등록').throwOnError()
  await restore()
  await expect(page).toHaveURL('http://127.0.0.1:4173/')
  expect(isDeepStrictEqual(payload.data, (await exportedFamily(data)).data)).toBe(true)
  await expect(page.getByRole('button', { name: '자동검증아기, 아이 선택' })).toBeVisible()
  await page.getByRole('button', { name: '자동검증아기, 아이 선택' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /백업검증 둘째/ })
    .click()
  await expect(page.getByRole('button', { name: '백업검증 둘째, 아이 선택' })).toBeVisible()
  await page.goto('/preparation')
  await expect(page.getByText('도서관 등록', { exact: true })).toBeVisible()
})
