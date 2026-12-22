import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FamilyBackup } from '../../../src/lib/backupSchema'
import type { Json } from '../../../src/lib/database.types'
import { exampleBackup } from '../../../src/test/backupFixture'
import { createAnonClient, createUserClient } from '../supabase'

// SEC-01·02: 모든 테이블과 실제 다자녀 앱의 RPC를 공개 키로 호출한다.
// 테스트 계정 A·B의 가명 기록만 대상으로 하며, 타 계정에 대한 쓰기는 모두 실패해야 한다.
type User = Awaited<ReturnType<typeof createUserClient>>
const tables = [
  'children',
  'body_measures',
  'milestones',
  'sleep_logs',
  'foods',
  'photos',
  'recipes',
  'recipe_ingredients',
  'meal_entries',
  'meal_entry_foods',
  'meal_entry_recipes',
  'food_status_history',
  'shopping_items',
  'preparation_tasks',
] as const
const edits = {
  children: { nickname: '외부 수정' },
  body_measures: { memo: '외부 수정' },
  milestones: { memo: '외부 수정' },
  sleep_logs: { memo: '외부 수정' },
  foods: { memo: '외부 수정' },
  photos: { storage_path: '외부 수정' },
  recipes: { name: '외부 수정' },
  recipe_ingredients: { name: '외부 수정' },
  meal_entries: { memo: '외부 수정' },
  meal_entry_foods: { food_name: '외부 수정' },
  meal_entry_recipes: { recipe_name: '외부 수정' },
  food_status_history: { reason: '외부 수정' },
  shopping_items: { memo: '외부 수정' },
  preparation_tasks: { memo: '외부 수정' },
} satisfies Record<(typeof tables)[number], object>
let a: User, b: User
let originalA: FamilyBackup, originalB: FamilyBackup
let baselineA: FamilyBackup, baselineB: FamilyBackup
let childId: string, siblingId: string, otherChildId: string
let jpeg: Uint8Array
let photoPath: string
const anon = createAnonClient()

async function snapshot(user: User) {
  const { data, error } = await user.client.rpc('export_family_backup')
  if (error) throw new Error('가명 가족 백업 조회 실패')
  return data as unknown as FamilyBackup
}
async function restore(user: User, backup: FamilyBackup) {
  const { error } = await user.client.rpc('import_backup', { payload: backup as unknown as Json })
  if (error) throw new Error('가명 가족 백업 복구 실패')
}
async function seed(user: User) {
  const fixture = exampleBackup(user.userId)
  fixture.data.children[0].profile_photo = `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`
  fixture.data.meal_entries[0].eaten = true
  fixture.data.meal_entries[0].intake = 'good'
  const child = fixture.data.children[0].id
  const family: FamilyBackup = {
    ...fixture,
    schema_version: 4,
    data: {
      ...fixture.data,
      body_measures: fixture.data.body_measures.map((row) => ({ ...row, child_id: child })),
      milestones: fixture.data.milestones.map((row) => ({ ...row, child_id: child })),
      sleep_logs: fixture.data.sleep_logs.map((row) => ({ ...row, child_id: child })),
      foods: fixture.data.foods.map((row) => ({ ...row, child_id: child })),
      meal_entries: fixture.data.meal_entries.map((row) => ({ ...row, child_id: child })),
    },
  }
  await restore(user, family)
  return child
}
function blocked(result: { data: unknown; error: { code: string } | null }) {
  // 권한 오류 또는 RLS로 대상 행이 가려져야 한다. 통신 오류는 통과로 판정하지 않는다.
  if (result.error) expect(result.error.code).toBe('42501')
  else expect(result.data).toEqual([])
}

beforeAll(async () => {
  a = await createUserClient('A')
  b = await createUserClient('B')
  expect(a.userId !== b.userId).toBe(true)
  originalA = await snapshot(a)
  originalB = await snapshot(b)
  jpeg = new Uint8Array(await readFile(new URL('../../fixtures/photo.jpg', import.meta.url)))
  childId = await seed(a)
  otherChildId = await seed(b)
  siblingId = crypto.randomUUID()
  await a.client
    .rpc('register_sibling', {
      p_existing_child: childId,
      p_id: siblingId,
      p_nickname: '가명 둘째',
      p_birth_date: '2026-01-08',
    })
    .throwOnError()
  baselineA = await snapshot(a)
  baselineB = await snapshot(b)
  photoPath = baselineA.data.photos[0].storage_path
  expect(
    (
      await a.client.storage
        .from('recipe-photos')
        .upload(photoPath, jpeg, { contentType: 'image/jpeg' })
    ).error,
  ).toBeNull()
})
afterAll(async () => {
  try {
    if (photoPath)
      expect((await a.client.storage.from('recipe-photos').remove([photoPath])).error).toBeNull()
    if (originalA) await restore(a, originalA)
    if (originalB) await restore(b, originalB)
  } finally {
    await a?.client.auth.signOut({ scope: 'local' })
    await b?.client.auth.signOut({ scope: 'local' })
  }
})

describe('SEC-01 전체 테이블 접근 제어', () => {
  it.each(tables)('%s: 본인 조회, B·비로그인 읽기·삽입·수정·삭제 차단', async (table) => {
    // 이름·사진·메모 등은 모두 생성한 가명 데이터다.
    const target = baselineA.data[table][0]
    const owned = await a.client.from(table).select('id').eq('id', target.id)
    expect(owned.error).toBeNull()
    expect(owned.data).toEqual([{ id: target.id }])
    const ownB = await b.client.from(table).select('id').eq('id', baselineB.data[table][0].id)
    expect(ownB.error).toBeNull()
    expect(ownB.data).toHaveLength(1)

    for (const client of [b.client, anon]) {
      blocked(await client.from(table).select('*').eq('id', target.id))
      const id = crypto.randomUUID()
      // 실제 유효한 필드를 사용해 제약 오류가 권한 검증을 대신하지 않게 한다.
      const forged = { ...target, id, owner_id: a.userId }
      if (table === 'photos') Object.assign(forged, { storage_path: `${a.userId}/${id}.jpg` })
      if (table === 'milestones') Object.assign(forged, { title: '권한 검증 삽입' })
      if (table === 'foods') Object.assign(forged, { name: '권한 검증 삽입' })
      // 테이블 이름과 백업 행은 같은 반복 항목에서 선택한다. 생성 타입은 동적 테이블 유니온을 연결하지 못한다.
      expect((await client.from(table).insert(forged as never)).error?.code).toBe('42501')
      blocked(await client.from(table).update(edits[table]).eq('id', target.id).select('id'))
      blocked(await client.from(table).delete().eq('id', target.id).select('id'))
    }
    expect((await a.client.from(table).select('id').eq('id', target.id)).data).toHaveLength(1)
  })
})

describe('SEC-02 실제 다자녀 API·사진 접근', () => {
  it('타인 아이 ID를 직접 넣거나 본인 기록의 아이를 타인·형제로 바꾸지 못한다', async () => {
    const date = '2026-10-05'
    for (const client of [b.client, anon]) {
      const writes = [
        client.from('body_measures').insert({ child_id: childId, date, height_cm: 70 }),
        client
          .from('milestones')
          .insert({ child_id: childId, date, title: '외부 기록', type: 'word' }),
        client
          .from('sleep_logs')
          .insert({ child_id: childId, date, bed_time: `${date}T21:00`, naps: [] }),
      ]
      for (const write of writes) expect(['23503', '42501']).toContain((await write).error?.code)
    }
    for (const table of ['body_measures', 'milestones', 'sleep_logs'] as const) {
      const record = baselineA.data[table][0]
      for (const other of [siblingId, otherChildId])
        expect(
          (await a.client.from(table).update({ child_id: other }).eq('id', record.id)).error?.code,
        ).toBe('23514')
    }
  })

  it('다른 아이의 음식·기본 음식·식단·형제 등록 API 요청을 거부하고 집계를 공개하지 않는다', async () => {
    const meal = baselineA.data.meal_entries[0]
    const food = baselineA.data.meal_entry_foods[0].food_id!
    const args = {
      p_child_id: childId,
      date: '2026-10-05',
      meal_type: 'lunch',
      eaten: true,
      menu_name: '외부 메뉴',
    }
    const sibling = {
      p_existing_child: childId,
      p_id: crypto.randomUUID(),
      p_nickname: '외부 아이',
      p_birth_date: '2026-01-08',
    }
    expect(
      (await a.client.rpc('food_meal_counts_for_child', { p_child_id: childId })).data,
    ).toEqual([{ food_id: food, eaten_count: 1 }])
    expect(
      (await b.client.rpc('food_meal_counts_for_child', { p_child_id: childId })).data,
    ).toEqual([])
    expect(
      (await anon.rpc('food_meal_counts_for_child', { p_child_id: childId })).error?.code,
    ).toBe('42501')
    expect(
      (
        await b.client.rpc('add_food_for_child', {
          p_child_id: childId,
          name: '외부 음식',
          food_group: 'etc',
        })
      ).error?.code,
    ).toBe('23503')
    expect(
      (await b.client.rpc('seed_default_foods_for_child', { p_child_id: childId })).error?.code,
    ).toBe('42501')
    expect((await b.client.rpc('save_meal_for_child', args)).error?.code).toBe('23503')
    expect(
      (
        await b.client.rpc('save_meal_for_child', {
          ...args,
          p_child_id: otherChildId,
          id: meal.id,
        })
      ).error?.code,
    ).toBe('P0002')
    expect((await b.client.rpc('register_sibling', sibling)).error?.code).toBe('23503')
    for (const request of [
      anon.rpc('register_sibling', sibling),
      anon.rpc('add_food_for_child', { p_child_id: childId, name: '외부 음식', food_group: 'etc' }),
      anon.rpc('seed_default_foods_for_child', { p_child_id: childId }),
      anon.rpc('save_meal_for_child', args),
    ])
      expect((await request).error?.code).toBe('42501')
    // 같은 계정 형제의 음식도 다른 아이의 식단에는 섞을 수 없다.
    expect(
      (
        await a.client.rpc('save_meal_for_child', {
          ...args,
          p_child_id: siblingId,
          foods: [{ food_id: food }],
        })
      ).error?.code,
    ).toBe('23503')
  })

  it('버전이 있는 식단 저장·이동·복사·상태·삭제와 홈 수면 일괄 저장의 외부 요청을 차단한다', async () => {
    const meal = baselineA.data.meal_entries[0]
    const sleep = baselineA.data.sleep_logs[0]
    const version = { id: meal.id, p_child_id: childId, p_expected_updated_at: meal.updated_at }
    const target = { date: '2026-10-05', meal_type: 'lunch' }
    for (const [client, code] of [
      [b.client, 'PT409'],
      [anon, '42501'],
    ] as const) {
      const calls = [
        client.rpc('save_meal_for_child_versioned', {
          ...version,
          ...target,
          eaten: true,
          foods: [],
          recipes: [],
          menu_name: '외부 변경',
        }),
        client.rpc('move_meal_entry_versioned', { ...version, ...target, uncheck: false }),
        client.rpc('copy_meal_entry_versioned', { ...version, ...target }),
        client.rpc('set_meal_status_versioned', { ...version, status: 'planned' }),
        client.rpc('delete_meal_entry_versioned', version),
      ]
      for (const call of calls) expect((await call).error?.code).toBe(code)
      expect(
        (
          await client.rpc('save_home_sleep', {
            p_child_id: childId,
            p_changes: [
              {
                id: sleep.id,
                expected_version: sleep.updated_at,
                date: sleep.date,
                naps: [],
                memo: '외부 변경',
              },
            ],
          })
        ).error?.code,
      ).toBe(code)
      const createSleep = await client.rpc('save_home_sleep', {
        p_child_id: childId,
        p_changes: [{ date: target.date, bed_time: `${target.date}T21:00`, naps: [] }],
      })
      expect(['23503', '42501']).toContain(createSleep.error?.code)
    }
  })

  it('백업은 본인 가족만 내보내고 외부 계정 삭제·확정 복원·내부 함수를 차단한다', async () => {
    const backup = await snapshot(b)
    expect(backup.source_owner_id).toBe(b.userId)
    expect(backup.data.children.map((child) => child.id)).toEqual([otherChildId])
    for (const table of tables) {
      expect(backup.data[table]).toHaveLength(1)
      expect(
        backup.data[table].some((row) =>
          baselineA.data[table].some((other) => other.id === row.id),
        ),
      ).toBe(false)
    }
    expect((await anon.rpc('export_family_backup')).error?.code).toBe('42501')
    const payload = baselineA as unknown as Json
    for (const client of [b.client, anon]) {
      const calls = [
        client.rpc('delete_child_records', {
          expected_owner_id: a.userId,
          target_child_id: childId,
        }),
        client.rpc('delete_all_data', { expected_owner_id: a.userId }),
        client.rpc('withdraw_account', { expected_owner_id: a.userId }),
        client.rpc('restore_confirmed_backup', { expected_owner_id: a.userId, payload }),
        client.rpc('import_backup_rows', { payload }),
        client.rpc('require_meal_version', {
          p_id: baselineA.data.meal_entries[0].id,
          p_child_id: childId,
          p_expected_updated_at: baselineA.data.meal_entries[0].updated_at,
        }),
      ]
      for (const call of calls) expect((await call).error?.code).toBe('42501')
    }
    // 타인 아이 ID를 넣어도 본인 삭제 범위 밖의 기록에는 영향이 없다.
    expect(
      (
        await b.client.rpc('delete_child_records', {
          expected_owner_id: b.userId,
          target_child_id: childId,
        })
      ).data,
    ).toBe(otherChildId)
    expect(
      (await b.client.rpc('require_withdrawal_otp', { expected_owner_id: b.userId })).error
        ?.message,
    ).toBe('withdrawal_reauth')
  })

  it('타인·비로그인은 사진 서명·목록·복사·이동·수정·삭제를 할 수 없다', async () => {
    const bucket = 'recipe-photos'
    const own = await a.client.storage.from(bucket).download(photoPath)
    expect(own.error).toBeNull()
    expect(new Uint8Array(await own.data!.arrayBuffer())).toEqual(jpeg)
    for (const client of [b.client, anon]) {
      const storage = client.storage.from(bucket)
      expect((await storage.download(photoPath)).error).toBeTruthy()
      expect((await storage.createSignedUrl(photoPath, 60)).error).toBeTruthy()
      const signed = await storage.createSignedUrls([photoPath], 60)
      expect(signed.data?.some((item) => Boolean(item.signedUrl)) ?? false).toBe(false)
      expect((await storage.list(a.userId)).data ?? []).toEqual([])
      const target = `${b.userId}/${crypto.randomUUID()}.jpg`
      expect((await storage.copy(photoPath, target)).error).toBeTruthy()
      expect((await storage.move(photoPath, target)).error).toBeTruthy()
      expect(
        (await storage.update(photoPath, jpeg, { contentType: 'image/jpeg' })).error,
      ).toBeTruthy()
      await storage.remove([photoPath])
      expect((await b.client.storage.from(bucket).download(target)).error).toBeTruthy()
    }
    const check = await a.client.storage.from(bucket).download(photoPath)
    expect(check.error).toBeNull()
    expect(new Uint8Array(await check.data!.arrayBuffer())).toEqual(jpeg)
  })

  it('외부 요청 후 A·B의 전체 기록이 원래 가명 상태와 동일하다', async () => {
    expect(JSON.stringify((await snapshot(a)).data) === JSON.stringify(baselineA.data)).toBe(true)
    expect(JSON.stringify((await snapshot(b)).data) === JSON.stringify(baselineB.data)).toBe(true)
  })
})
