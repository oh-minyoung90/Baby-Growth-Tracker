import { toContentKey } from '@/domain/text'
import type { Food } from './foodApi'

/** 같은 재료도 아이마다 음식 ID와 주의 상태가 다르다. 직접 입력한 재료는 연결하지 않는다. */
export function recipeFoodResolver(foods: readonly Food[]) {
  const byId = new Map(foods.map((food) => [food.id, food]))
  const byName = new Map(foods.map((food) => [toContentKey(food.name), food]))
  return (id: string | null, linkedName?: string) =>
    id
      ? (byId.get(id) ?? (linkedName ? byName.get(toContentKey(linkedName)) : undefined))
      : undefined
}
