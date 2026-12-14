import { exportedFamily } from './data.ts'
import { day, expect, test } from './fixtures.ts'

test('아이 기록 삭제는 취소할 수 있고 형제와 공용 기록을 보존한다', async ({ page, data }) => {
  const first = (await exportedFamily(data)).data.children[0].id
  const second = crypto.randomUUID()
  await data.client
    .rpc('register_sibling', {
      p_existing_child: first,
      p_id: second,
      p_nickname: '삭제검증 둘째',
      p_birth_date: '2026-03-02',
    })
    .throwOnError()
  await data.client.from('preparation_tasks').insert({ name: '공용 일정' }).throwOnError()
  await data.client
    .from('body_measures')
    .insert([
      { child_id: first, date: day(), height_cm: 80 },
      { child_id: second, date: day(), height_cm: 75 },
    ])
    .throwOnError()
  const open = async () => {
    await page.getByRole('button', { name: '이 아이 기록 삭제' }).click()
    return page.getByRole('alertdialog')
  }
  await page.goto('/settings/child')
  const dialog = await open()
  await expect(dialog).toContainText('자동검증아기의 기록을 삭제할까요?')
  await dialog.getByRole('button', { name: '취소' }).click()
  expect((await exportedFamily(data)).data.children).toHaveLength(2)
  await open()
  await dialog.getByRole('button', { name: '아이 기록 삭제', exact: true }).click()
  await expect(page.getByRole('button', { name: '삭제검증 둘째, 아이 선택' })).toBeVisible()
  const after = (await exportedFamily(data)).data
  expect(after.children.map((child) => child.id)).toEqual([second])
  expect(after.body_measures.map((measure) => measure.child_id)).toEqual([second])
  expect(after.preparation_tasks.map((item) => item.name)).toEqual(['공용 일정'])

  await page.goto('/settings/child')
  await open()
  await dialog.getByRole('button', { name: '아이 기록 삭제', exact: true }).click()
  await expect(page).toHaveURL(/\/setup$/)
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible()
  expect((await exportedFamily(data)).data.preparation_tasks).toHaveLength(1)
})
