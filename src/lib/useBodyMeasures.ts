import { matchesInput, useRecoverableSave } from './useRecoverableSave'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createBodyMeasure,
  BodySaveError,
  deleteBodyMeasure,
  fetchBodyMeasures,
  updateBodyMeasure,
  type BodyMeasureInput,
} from './bodyApi'

export const BODY_MEASURES_QUERY_KEY = ['bodyMeasures'] as const

/** 측정 기록 목록 (최신순) */
export function useBodyMeasures() {
  return useQuery({
    queryKey: BODY_MEASURES_QUERY_KEY,
    queryFn: ({ signal }) => fetchBodyMeasures(signal),
  })
}

/**
 * 측정 기록 저장. id가 있으면 수정, 없으면 새로 만든다.
 * 저장 후 목록을 다시 불러와 바로 반영한다 (FR-BODY-07). 다시 불러올 때까지 저장 중으로 둔다.
 */
export function useSaveBodyMeasure() {
  const queryClient = useQueryClient()
  const mutationFn = useRecoverableSave(
    ({ id, input, updatedAt }: { id?: string; input: BodyMeasureInput; updatedAt?: string }) =>
      id
        ? updatedAt
          ? updateBodyMeasure(id, input, updatedAt)
          : updateBodyMeasure(id, input)
        : createBodyMeasure(input),
    async ({ id, input }) => {
      const record = (await fetchBodyMeasures()).find(
        (record) => record.id === id || (!id && record.date === input.date),
      )
      return record && matchesInput(record, input) ? record : undefined
    },
    (error) => error instanceof BodySaveError && error.reason === 'network',
  )
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BODY_MEASURES_QUERY_KEY }),
  })
}

export function useDeleteBodyMeasure() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, updatedAt }: { id: string; updatedAt?: string }) =>
      updatedAt ? deleteBodyMeasure(id, updatedAt) : deleteBodyMeasure(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BODY_MEASURES_QUERY_KEY }),
  })
}
