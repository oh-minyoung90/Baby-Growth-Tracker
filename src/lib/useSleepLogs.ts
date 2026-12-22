import { matchesInput, useRecoverableSave } from './useRecoverableSave'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createSleepLog,
  SleepSaveError,
  deleteSleepLog,
  fetchSleepLogs,
  saveHomeSleep,
  updateSleepLog,
  type SleepLog,
  type SleepLogInput,
} from './sleepApi'

/** 수면 기록 조회 키. 저장·삭제하면 다시 불러온다 */
export const SLEEP_LOGS_QUERY_KEY = ['sleepLogs'] as const

/** 수면 기록 전체 (수면일 최신순). 수면일당 1건이라 입력 화면도 이 목록에서 기록을 찾는다 */
export function useSleepLogs() {
  return useQuery({
    queryKey: SLEEP_LOGS_QUERY_KEY,
    queryFn: ({ signal }) => fetchSleepLogs(signal),
  })
}

// 저장·삭제 후 목록은 기다리지 않고 다시 불러온다. 입력 화면은 이 목록으로 수면일의 기록을 찾기 때문에,
// 기다리면 화면을 떠나기 전에 입력 화면이 새 목록으로 바뀌어 보인다 (예: 지운 기록 "찾을 수 없어요")

/** 수면 기록 저장. id가 있으면 수정, 없으면 새로 만든다 */
export function useSaveSleepLog() {
  const queryClient = useQueryClient()
  const mutationFn = useRecoverableSave(
    ({ id, input, updatedAt }: { id?: string; input: SleepLogInput; updatedAt?: string }) =>
      id
        ? updatedAt
          ? updateSleepLog(id, input, updatedAt)
          : updateSleepLog(id, input)
        : createSleepLog(input),
    async ({ id, input }) => {
      const record = (await fetchSleepLogs()).find(
        (record) => record.id === id || (!id && record.date === input.date),
      )
      return record && matchesInput(record, input) ? record : undefined
    },
    (error) => error instanceof SleepSaveError && error.reason === 'network',
  )
  return useMutation({
    mutationFn,
    onSuccess: (saved) => {
      // 다시 조회하는 중에도 목록과 수정 화면이 방금 저장한 값으로 열린다.
      queryClient.setQueryData<SleepLog[]>(
        SLEEP_LOGS_QUERY_KEY,
        (logs) =>
          logs &&
          [saved, ...logs.filter((log) => log.id !== saved.id)].sort((a, b) =>
            b.date.localeCompare(a.date),
          ),
      )
      void queryClient.invalidateQueries({ queryKey: SLEEP_LOGS_QUERY_KEY })
    },
  })
}

export function useDeleteSleepLog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, updatedAt }: { id: string; updatedAt?: string }) =>
      updatedAt ? deleteSleepLog(id, updatedAt) : deleteSleepLog(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: SLEEP_LOGS_QUERY_KEY }),
  })
}

export function useSaveHomeSleep() {
  const queryClient = useQueryClient()
  const mutationFn = useRecoverableSave(
    saveHomeSleep,
    async (changes) => {
      const records = await fetchSleepLogs()
      const saved = changes.map(({ previous, input }) =>
        records.find(
          (record) => (!previous || record.id === previous.id) && matchesInput(record, input),
        ),
      )
      return saved.every((record) => record !== undefined) ? saved : undefined
    },
    (error) => error instanceof SleepSaveError && error.reason === 'network',
  )
  return useMutation({
    mutationFn,
    onSuccess: (saved, changes) => {
      const dates = new Set(changes.map(({ input }) => input.date))
      queryClient.setQueryData<SleepLog[]>(
        SLEEP_LOGS_QUERY_KEY,
        (logs) =>
          logs &&
          [...saved, ...logs.filter((log) => !dates.has(log.date))].sort((a, b) =>
            b.date.localeCompare(a.date),
          ),
      )
      void queryClient.invalidateQueries({ queryKey: SLEEP_LOGS_QUERY_KEY })
    },
  })
}
