import { z } from 'zod'
import { todayString } from '@/domain/date'
import { sleepErrorMessage } from '@/domain/sleep'
import { calculateSleepValues } from './sleepSchema'

const time = z.union([z.literal(''), z.iso.time({ precision: -1 })], {
  error: '올바른 시간을 선택해 주세요',
})

export const sleepDefaultsSchema = z
  .object({ bedTime: time, wakeTime: time, napStart: time, napEnd: time })
  .superRefine(({ bedTime, wakeTime, napStart, napEnd }, ctx) => {
    if (Boolean(bedTime) !== Boolean(wakeTime)) {
      ctx.addIssue({
        code: 'custom',
        path: [bedTime ? 'wakeTime' : 'bedTime'],
        message: '밤잠의 잠든 시간과 일어난 시간을 모두 선택해 주세요',
      })
    } else if (bedTime && wakeTime) {
      const night = calculateSleepValues({ date: todayString(), bedTime, wakeTime, naps: [] })
      const error = night?.errors[0]
      if (error) {
        ctx.addIssue({ code: 'custom', path: ['wakeTime'], message: sleepErrorMessage(error) })
      }
    }

    if (Boolean(napStart) !== Boolean(napEnd)) {
      ctx.addIssue({
        code: 'custom',
        path: [napStart ? 'napEnd' : 'napStart'],
        message: '낮잠의 시작 시간과 종료 시간을 모두 선택해 주세요',
      })
    } else if (napStart && napEnd <= napStart) {
      ctx.addIssue({
        code: 'custom',
        path: ['napEnd'],
        message: '낮잠 종료 시간은 시작 시간보다 늦어야 해요',
      })
    }
  })

export type SleepDefaults = z.infer<typeof sleepDefaultsSchema>

const emptyDefaults: SleepDefaults = { bedTime: '', wakeTime: '', napStart: '', napEnd: '' }

function storageKey(childId: string): string {
  return `bgt-sleep-defaults:${childId}`
}

export function getSleepDefaults(childId: string): SleepDefaults {
  try {
    const stored = window.localStorage.getItem(storageKey(childId))
    if (stored) {
      const result = sleepDefaultsSchema.safeParse(JSON.parse(stored))
      if (result.success) return result.data
    }
  } catch {
    // 읽기 권한이 없거나 저장값이 손상되면 미설정 상태로 연다.
  }
  return emptyDefaults
}

export function saveSleepDefaults(childId: string, defaults: SleepDefaults): void {
  const key = storageKey(childId)
  if (defaults.bedTime || defaults.napStart) {
    window.localStorage.setItem(key, JSON.stringify(defaults))
  } else {
    window.localStorage.removeItem(key)
  }
}

export function clearSleepDefaults(childId: string) {
  try {
    localStorage.removeItem(storageKey(childId))
  } catch {
    // 서버 삭제 후 브라우저 저장소 정리는 가능한 경우에만 한다.
  }
}
