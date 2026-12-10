import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth'
import {
  ChildSaveError,
  fetchMyChild,
  registerFirstChild,
  updateChild,
  type ChildInput,
} from './childApi'
import { FOODS_QUERY_KEY } from './useFoods'

export const CHILD_QUERY_KEY = ['child'] as const

/** 아이 정보 조회 (로그인한 경우에만) */
export function useChild() {
  const auth = useAuth()
  return useQuery({
    queryKey: CHILD_QUERY_KEY,
    queryFn: fetchMyChild,
    enabled: auth.status === 'signedIn',
  })
}

/** 첫 등록에는 기본 음식이 포함된다. 수정은 폼을 열 때 선택한 아이에게만 적용한다. */
export function useSaveChild(childId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ChildInput) =>
      childId === undefined ? registerFirstChild(input) : updateChild(childId, input),
    onSuccess: (child) => {
      queryClient.setQueryData(CHILD_QUERY_KEY, child)
      if (childId === undefined) void queryClient.invalidateQueries({ queryKey: FOODS_QUERY_KEY })
    },
    onError: async (error) => {
      if (error instanceof ChildSaveError && error.reason === 'alreadyRegistered') {
        await queryClient.invalidateQueries({ queryKey: CHILD_QUERY_KEY })
      }
    },
  })
}
