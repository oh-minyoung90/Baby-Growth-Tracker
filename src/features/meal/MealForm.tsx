import { useSingleSubmit } from '@/lib/useSingleSubmit'
import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useController, useForm, useWatch } from 'react-hook-form'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ChoiceChips } from '@/components/ChoiceChips'
import { DeleteRecordButton } from '@/components/DeleteRecordButton'
import { RecordConflictError } from '@/lib/recordConflict'
import { RecordConflictNotice } from '@/components/RecordConflictNotice'
import { ErrorBanner } from '@/components/ErrorBanner'
import { FieldError } from '@/components/form/Field'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/button'
import { formatDateLabel, todayString } from '@/domain/date'
import { MealSaveError, type MealEntry } from '@/lib/mealApi'
import {
  MEAL_MENU_MAX_LENGTH,
  MEAL_STATUSES,
  getMealStatus,
  mealTypeLabel,
  type MealType,
} from '@/lib/mealTypes'
import { NETWORK_ERROR_MESSAGES } from '@/lib/messages'
import { mealCautionFoods, mealCautionMessage } from '@/lib/mealCaution'
import { notifyMealSaved } from '@/lib/mealNotify'
import { saveRecipe } from '@/lib/recipeApi'
import { useMealRecipes } from '@/lib/useMealRecipes'
import { useFoods } from '@/lib/useFoods'
import { useDeleteMeal, useSaveMeal } from '@/lib/useMeals'
import { useInvalidateRecipes } from '@/lib/useRecipes'
import { MEAL_MESSAGES, mealSchema, type MealFormOutput, type MealFormValues } from './mealSchema'
import { MealCautionNotice } from './MealCautionNotice'
import { MealFoodPicker } from './MealFoodPicker'
import { MealRecipePicker } from './MealRecipePicker'

export function MealForm({
  date,
  type,
  initial,
  birthDate,
  onDone,
  onPendingChange,
}: {
  date: string
  type: MealType
  initial?: MealEntry
  birthDate?: string
  onDone: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const catalog = useFoods()
  const recipeCatalog = useMealRecipes()
  const recipeOptions = recipeCatalog.options
  const [confirmedValues, setConfirmedValues] = useState<MealFormOutput | null>(null)
  const save = useSaveMeal()
  const remove = useDeleteMeal()
  const [updatedAt] = useState(initial?.updatedAt)
  const [conflict, setConflict] = useState(false)
  const [failed, setFailed] = useState<'save' | 'delete' | null>(null)
  const [creatingItem, setCreatingItem] = useState(false)
  const future = date > todayString()
  const invalidateRecipes = useInvalidateRecipes()
  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<MealFormValues, unknown, MealFormOutput>({
    resolver: zodResolver(mealSchema(birthDate)),
    defaultValues: {
      date,
      foods: initial?.foods ?? [],
      recipes: initial?.recipes ?? [],
      status: future ? 'planned' : initial ? getMealStatus(initial) : 'eaten',
      menuName: initial?.menuName ?? '',
      memo: initial?.memo ?? '',
    },
  })
  const foods = useWatch({ control, name: 'foods' })
  const recipes = useWatch({ control, name: 'recipes' })
  const status = useController({ control, name: 'status' })
  const cautionFoods = mealCautionFoods(foods, recipes, catalog.data ?? [], recipeOptions)
  const warningsReady =
    catalog.isSuccess && !catalog.isFetching && recipeCatalog.isSuccess && !recipeCatalog.isFetching
  const busy = save.isPending || remove.isPending || creatingItem
  const onItemPending = (pending: boolean) => {
    setCreatingItem(pending)
    onPendingChange(pending)
  }
  const addRecipe = async (id: string, name: string) => {
    onItemPending(true)
    try {
      await saveRecipe(
        id,
        { name, servings: null, ingredients: [], steps: [], note: null, photoId: null },
        true,
      )
      await invalidateRecipes()
    } finally {
      onItemPending(false)
    }
  }
  const onError = (error: unknown, action: 'save' | 'delete') => {
    if (error instanceof RecordConflictError) {
      setConflict(true)
      return
    }
    if (!(error instanceof MealSaveError) || error.reason === 'network') {
      setFailed(action)
      return
    }
    const reason = error.reason
    if (reason === 'conflict') setConflict(true)
    else if (reason === 'beforeBirth') setError('date', { message: MEAL_MESSAGES.beforeBirth })
    else if (reason === 'futureDate') setError('status', { message: MEAL_MESSAGES.futureEaten })
    else if (reason === 'memoLength') setError('memo', { message: '500자까지 입력할 수 있어요' })
    else if (reason === 'menuLength')
      setError('menuName', { message: `${MEAL_MENU_MAX_LENGTH}자까지 입력할 수 있어요` })
    else if (reason === 'selection' || reason === 'staleItem')
      setError('foods', { message: MEAL_MESSAGES[reason] })
    else setError('root', { message: MEAL_MESSAGES[reason] })
  }
  const once = useSingleSubmit()
  const persist = once(async (values: MealFormOutput) => {
    if (conflict || busy || !warningsReady) return
    clearErrors('root')
    setFailed(null)
    onPendingChange(true)
    try {
      const result = await save.mutateAsync({
        id: initial?.id,
        input: { ...values, type },
        updatedAt,
      })
      notifyMealSaved(result)
      onDone()
    } catch (error) {
      onError(error, 'save')
    } finally {
      onPendingChange(false)
    }
  })
  const submit = handleSubmit(async (values) => {
    if (conflict || busy || !warningsReady) return
    if (cautionFoods.length > 0) setConfirmedValues(values)
    else await persist(values)
  })
  const onDelete = async () => {
    if (!initial || conflict) return
    setFailed(null)
    onPendingChange(true)
    try {
      await remove.mutateAsync({ id: initial.id, updatedAt })
      onDone()
    } catch (error) {
      onError(error, 'delete')
    } finally {
      onPendingChange(false)
    }
  }
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="rounded-button bg-soft px-3.5 py-3 text-sm font-bold text-soft-text">
        {formatDateLabel(date)} · {mealTypeLabel(type)}
      </p>
      {conflict && <RecordConflictNotice />}
      <MealCautionNotice foods={cautionFoods} />
      {errors.date?.message && <FieldError>{errors.date.message}</FieldError>}
      {errors.root?.message && <FieldError>{errors.root.message}</FieldError>}
      {failed && (
        <ErrorBanner
          message={NETWORK_ERROR_MESSAGES[failed]}
          onRetry={() => (failed === 'save' ? void submit() : void onDelete())}
          retrying={busy}
        />
      )}
      <fieldset disabled={busy} className="contents">
        <MealFoodPicker
          selected={foods}
          disabled={busy}
          error={errors.foods?.message}
          onPendingChange={onItemPending}
          onChange={(items) =>
            setValue('foods', items, { shouldValidate: true, shouldDirty: true })
          }
        />
        <MealRecipePicker
          options={recipeOptions}
          loading={recipeCatalog.isPending}
          failed={recipeCatalog.isError}
          retrying={recipeCatalog.isFetching}
          onRetry={() => void recipeCatalog.refetch()}
          selected={recipes}
          disabled={busy}
          onCreate={addRecipe}
          onChange={(items) => {
            setValue('recipes', items, { shouldDirty: true })
            clearErrors('foods')
          }}
        />
        <TextField
          control={control}
          name="menuName"
          label="메뉴 직접 입력 (선택)"
          placeholder="예: 외식 돈가스, 시판 소고기죽"
          maxLength={MEAL_MENU_MAX_LENGTH}
        />
        <fieldset disabled={busy} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-bold">식사 상태</legend>
          <ChoiceChips
            label="식사 상태"
            options={future ? [MEAL_STATUSES[0]] : [...MEAL_STATUSES]}
            value={status.field.value}
            onChange={status.field.onChange}
          />
          {future && (
            <p className="text-[13px] text-muted-foreground">내일 이후 식단은 예정으로 저장돼요</p>
          )}
          {errors.status?.message && <FieldError>{errors.status.message}</FieldError>}
        </fieldset>
        <TextField
          control={control}
          name="memo"
          label="메모"
          maxLength={500}
          multiline
          placeholder="예: 반 공기 먹었어요"
          id="meal-memo"
        />
        <div className="grid grid-cols-2 gap-2.5">
          <Button type="button" size="lg" variant="soft" onClick={onDone}>
            취소
          </Button>
          <Button type="submit" size="lg" disabled={conflict || !warningsReady}>
            {save.isPending ? '저장하는 중…' : '저장'}
          </Button>
        </div>
        {initial && !conflict && (
          <DeleteRecordButton
            onConfirm={() => void onDelete()}
            pending={busy}
            title="이 식단을 삭제할까요?"
            description="삭제하면 음식 상태와 처음 먹은 날도 다시 계산돼요"
          />
        )}
      </fieldset>
      <ConfirmDialog
        open={confirmedValues !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmedValues(null)
        }}
        title={mealCautionMessage(cautionFoods)}
        description="음식을 확인한 후 저장해 주세요. 계획으로 저장할 때도 주의가 필요해요."
        confirmLabel="그래도 저장"
        onConfirm={() => {
          if (confirmedValues) void persist(confirmedValues)
        }}
      />
    </form>
  )
}
