import { RecordConflictError } from './recordConflict'
import { useState } from 'react'
import { randomId } from './randomId'
import { matchesInput, useRecoverableSave } from './useRecoverableSave'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteTask,
  fetchTask,
  fetchTasks,
  saveTask,
  setTaskCompleted,
  type TaskInput,
} from './taskApi'
export const TASK_QUERY_KEY = ['preparation-tasks'] as const
export function useTasks() {
  return useQuery({
    queryKey: [...TASK_QUERY_KEY, 'list'],
    queryFn: ({ signal }) => fetchTasks(signal),
  })
}
export function useTask(id?: string) {
  return useQuery({
    queryKey: [...TASK_QUERY_KEY, 'item', id],
    queryFn: () => fetchTask(id!),
    enabled: !!id,
  })
}
export function useSaveTask() {
  const client = useQueryClient()
  const [createId] = useState(randomId)
  const mutationFn = useRecoverableSave(
    ({ input, id }: { input: TaskInput; id?: string }) => saveTask(input, id, createId),
    async ({ input, id }) => {
      const task = await fetchTask(id ?? createId)
      if (!task) return undefined
      if (matchesInput(task, input)) return task
      if (!id) throw new RecordConflictError()
      return undefined
    },
    () => true,
  )
  return useMutation({
    mutationFn,
    onSuccess: () => client.invalidateQueries({ queryKey: TASK_QUERY_KEY }),
  })
}
export function useSetTaskCompleted() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
      setTaskCompleted(id, completed),
    onSuccess: () => client.invalidateQueries({ queryKey: TASK_QUERY_KEY }),
  })
}
export function useDeleteTask() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: deleteTask,
    onSuccess: (_, id) =>
      client.invalidateQueries({
        queryKey: TASK_QUERY_KEY,
        predicate: (query) => query.queryKey[2] !== id,
      }),
  })
}
