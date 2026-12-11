import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from './auth'
import {
  ChildSaveError,
  fetchMyChild,
  registerFirstChild,
  registerSibling,
  updateChild,
  type ChildInput,
} from './childApi'
import { bindChild } from './childSelection'
import { FOODS_QUERY_KEY } from './useFoods'

export const CHILD_QUERY_KEY = ['child'] as const

/** 아이 정보 조회 (로그인한 경우에만) */
export function useChild() {
  const auth = useAuth()
  const owner = auth.session?.user?.id
  return useQuery({
    queryKey: [...CHILD_QUERY_KEY, owner],
    queryFn: ({ signal }) => fetchMyChild(owner!, signal),
    enabled: auth.status === 'signedIn',
  })
}

/** 첫 등록에는 기본 음식이 포함된다. 수정은 폼을 열 때 선택한 아이에게만 적용한다. */
export function useSaveChild(childId?: string, siblingRequestId?: string) {
  const owner = useAuth().session?.user?.id
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ChildInput) => {
      if (childId && siblingRequestId) return registerSibling(childId, siblingRequestId, input)
      return childId === undefined ? registerFirstChild(input) : updateChild(childId, input)
    },
    onSuccess: (child) => {
      if (siblingRequestId) return
      if (owner) bindChild(owner, child.id)
      queryClient.setQueryData([...CHILD_QUERY_KEY, owner], child)
      if (childId === undefined) void queryClient.invalidateQueries({ queryKey: FOODS_QUERY_KEY })
    },
    onError: async (error) => {
      if (error instanceof ChildSaveError && error.reason === 'alreadyRegistered') {
        await queryClient.invalidateQueries({ queryKey: CHILD_QUERY_KEY })
      }
    },
  })
}
