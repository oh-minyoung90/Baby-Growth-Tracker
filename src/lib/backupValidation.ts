import {
  BACKUP_LABELS,
  BACKUP_MAX_ROWS,
  backupSchema,
  childBackupTables,
  type Backup,
  type BackupTable,
} from './backupSchema'
export type BackupErrorReason =
  'accountChanged' | 'multiChild' | 'format' | 'newerVersion' | 'size' | 'invalid' | 'network'
export const BACKUP_MESSAGES: Record<BackupErrorReason, string> = {
  accountChanged: '로그인 계정이 바뀌었어요. 백업 파일을 다시 선택해 주세요.',
  multiChild: '여러 아이가 등록된 계정에는 한 자녀 형식의 백업을 가져올 수 없어요.',
  format: 'JSON 형식의 백업 파일을 선택해 주세요',
  newerVersion: '현재 앱보다 높은 버전의 백업이에요. 앱을 업데이트한 뒤 다시 시도해 주세요',
  size: '백업은 10MB 이하, 기록은 20,000개 이하인 파일을 선택해 주세요',
  invalid: '백업 내용이 올바르지 않거나 현재 입력 규칙에 맞지 않아요. 기존 데이터는 유지됐어요',
  network: '요청을 완료하지 못했어요. 연결을 확인하고 다시 시도해 주세요',
}
export class BackupError extends Error {
  readonly reason: BackupErrorReason
  constructor(reason: BackupErrorReason, detail?: string) {
    super(detail ?? BACKUP_MESSAGES[reason])
    this.reason = reason
  }
}
const references: [BackupTable, string, BackupTable][] = [
  ['recipes', 'photo_id', 'photos'],
  ['recipe_ingredients', 'recipe_id', 'recipes'],
  ['recipe_ingredients', 'food_id', 'foods'],
  ['meal_entry_foods', 'meal_entry_id', 'meal_entries'],
  ['meal_entry_foods', 'food_id', 'foods'],
  ['meal_entry_recipes', 'meal_entry_id', 'meal_entries'],
  ['meal_entry_recipes', 'recipe_id', 'recipes'],
  ['food_status_history', 'food_id', 'foods'],
  ['food_status_history', 'meal_entry_id', 'meal_entries'],
]
/** 파일과 서버 응답을 같은 스키마로 검증한다. 비밀키·서명 URL은 형식에 포함하지 않는다. */
export function validateBackup(value: unknown): Backup {
  if (
    value &&
    typeof value === 'object' &&
    'schema_version' in value &&
    typeof value.schema_version === 'number' &&
    value.schema_version > 4
  )
    throw new BackupError('newerVersion')
  // v1에는 쇼핑 테이블이 없었다. v1에 임의의 새 테이블을 섞은 파일은 거부한다.
  if (
    value &&
    typeof value === 'object' &&
    'schema_version' in value &&
    value.schema_version === 1 &&
    'data' in value &&
    value.data &&
    typeof value.data === 'object' &&
    !Array.isArray(value.data) &&
    !('shopping_items' in value.data)
  ) {
    value = { ...value, schema_version: 2, data: { ...value.data, shopping_items: [] } }
  }
  // v1·v2 전체 복원에는 할 일이 없으므로 빈 목록으로 확장한다. 숨겨진 새 테이블은 허용하지 않는다.
  if (
    value &&
    typeof value === 'object' &&
    'schema_version' in value &&
    value.schema_version === 2 &&
    'data' in value &&
    value.data &&
    typeof value.data === 'object' &&
    !Array.isArray(value.data) &&
    !('preparation_tasks' in value.data)
  ) {
    value = { ...value, schema_version: 3, data: { ...value.data, preparation_tasks: [] } }
  }
  const parsed = backupSchema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const table = String(issue.path[1]) as BackupTable
    throw new BackupError(
      'invalid',
      BACKUP_LABELS[table]
        ? `${BACKUP_LABELS[table]}의 ${typeof issue.path[2] === 'number' ? `${issue.path[2] + 1}번째 ` : ''}필수 항목·형식·길이를 확인해 주세요`
        : undefined,
    )
  }
  const payload = parsed.data
  const tables = Object.keys(BACKUP_LABELS) as BackupTable[]
  const total = tables.reduce((sum, table) => sum + payload.data[table].length, 0)
  if (total > BACKUP_MAX_ROWS) throw new BackupError('size')
  if (payload.schema_version === 3 && payload.data.children.length > 1)
    throw new BackupError('multiChild')
  if (payload.schema_version === 3 && !payload.data.children.length && total > 0)
    throw new BackupError('invalid', '아이 정보가 없어요. 백업 파일을 확인해 주세요')
  const ids = Object.fromEntries(
    tables.map((table) => [table, new Set(payload.data[table].map((row) => row.id))]),
  ) as Record<BackupTable, Set<string>>
  for (const table of tables)
    if (ids[table].size !== payload.data[table].length)
      throw new BackupError('invalid', `${BACKUP_LABELS[table]}에 중복된 기록 ID가 있어요`)
  for (const [table, column, target] of references)
    for (const row of payload.data[table]) {
      const id = (row as unknown as Record<string, unknown>)[column]
      if (id !== null && (typeof id !== 'string' || !ids[target].has(id)))
        throw new BackupError('invalid', `${BACKUP_LABELS[table]}의 연결된 기록이 백업에 없어요`)
    }
  if (payload.schema_version === 4) {
    for (const table of childBackupTables)
      if (payload.data[table].some((row) => !ids.children.has(row.child_id)))
        throw new BackupError('invalid', `${BACKUP_LABELS[table]}의 아이 정보가 백업에 없어요`)
    const foodChildren = new Map(payload.data.foods.map((row) => [row.id, row.child_id]))
    const mealChildren = new Map(payload.data.meal_entries.map((row) => [row.id, row.child_id]))
    for (const row of [...payload.data.meal_entry_foods, ...payload.data.food_status_history])
      if (
        row.food_id &&
        row.meal_entry_id &&
        foodChildren.get(row.food_id) !== mealChildren.get(row.meal_entry_id)
      )
        throw new BackupError('invalid', '식단과 음식에 연결된 아이가 서로 달라요')
  }
  for (const photo of payload.data.photos)
    if (photo.storage_path !== `${payload.source_owner_id}/${photo.id}.jpg`)
      throw new BackupError('invalid', '사진 경로가 백업 계정의 경로와 맞지 않아요')
  return payload
}
