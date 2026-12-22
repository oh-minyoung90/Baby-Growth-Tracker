import { RecordConflictError } from './recordConflict'
import { useState } from 'react'
import { randomId } from './randomId'
import { matchesInput, useRecoverableSave } from './useRecoverableSave'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteShoppingItem,
  fetchShoppingItem,
  fetchShoppingItems,
  saveShoppingItem,
  setShoppingStatus,
  type ShoppingInput,
} from './shoppingApi'
export const SHOPPING_QUERY_KEY = ['shopping'] as const
export function useShoppingItems() {
  return useQuery({
    queryKey: [...SHOPPING_QUERY_KEY, 'list'],
    queryFn: ({ signal }) => fetchShoppingItems(signal),
  })
}
export function useShoppingItem(id?: string) {
  return useQuery({
    queryKey: [...SHOPPING_QUERY_KEY, 'item', id],
    queryFn: () => fetchShoppingItem(id!),
    enabled: !!id,
  })
}
export function useSaveShopping() {
  const client = useQueryClient()
  const [createId] = useState(randomId)
  const mutationFn = useRecoverableSave(
    ({ input, id, savedOnly }: { input: ShoppingInput; id?: string; savedOnly?: boolean }) =>
      saveShoppingItem(input, id, savedOnly, createId),
    async ({ input, id }) => {
      const item = await fetchShoppingItem(id ?? createId)
      if (!item) return undefined
      if (matchesInput(item, input)) return item
      if (!id) throw new RecordConflictError()
      return undefined
    },
    () => true,
  )
  return useMutation({
    mutationFn,
    onSuccess: () => client.invalidateQueries({ queryKey: SHOPPING_QUERY_KEY }),
  })
}
export function useSetShoppingStatus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'pending' | 'purchased' }) =>
      setShoppingStatus(id, status),
    onSuccess: () => client.invalidateQueries({ queryKey: SHOPPING_QUERY_KEY }),
  })
}
export function useDeleteShopping() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteShoppingItem(id),
    onSuccess: (_, id) =>
      client.invalidateQueries({
        queryKey: SHOPPING_QUERY_KEY,
        predicate: (query) => query.queryKey[2] !== id,
      }),
  })
}
