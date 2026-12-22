import { useRef } from 'react'
import { RecordConflictError } from './recordConflict'

/** 서버에 반영된 값과 이번 입력의 필드만 비교한다. ID·갱신 시각 등은 제외한다. */
export function matchesInput<T extends object>(saved: T, input: T) {
  return Object.entries(input).every(
    ([key, value]) => JSON.stringify(saved[key as keyof T]) === JSON.stringify(value),
  )
}

/** 응답 유실은 성공/실패를 확정할 수 없다. 재전송 전에 기존 저장 결과를 확인한다. */
export function useRecoverableSave<Variables, Result>(
  write: (variables: Variables) => Promise<Result>,
  readSaved: (variables: Variables) => Promise<Result | undefined>,
  uncertain: (error: unknown) => boolean,
) {
  const pending = useRef<{ variables: Variables; error: unknown } | null>(null)

  return async (variables: Variables): Promise<Result> => {
    const previous = pending.current
    if (previous) {
      if (!navigator.onLine) throw previous.error
      const saved = await readSaved(previous.variables).catch((error: unknown) => {
        if (error instanceof RecordConflictError) {
          pending.current = null
          throw error
        }
        throw previous.error
      })
      if (saved !== undefined) {
        pending.current = null
        // 실패 안내 후 입력을 바꿨다면 이전 저장 내용을 확인한 뒤 수정하도록 한다.
        if (JSON.stringify(previous.variables) !== JSON.stringify(variables))
          throw new RecordConflictError()
        return saved
      }
    }

    try {
      const result = await write(variables)
      pending.current = null
      return result
    } catch (error) {
      // 이전 요청이 늦게 반영되어 재전송이 중복·충돌로 끝난 경우도 확인한다.
      if (uncertain(error) || previous) {
        pending.current = uncertain(error) ? { variables, error } : null
        if (navigator.onLine) {
          const saved = await readSaved(variables).catch((readError: unknown) => {
            if (readError instanceof RecordConflictError) {
              pending.current = null
              throw readError
            }
            return undefined
          })
          if (saved !== undefined) {
            pending.current = null
            return saved
          }
        }
      }
      throw error
    }
  }
}
