import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Moon, Sun } from 'lucide-react'
import { useController, useForm, useWatch, type Control } from 'react-hook-form'
import { ErrorBanner } from '@/components/ErrorBanner'
import { Field } from '@/components/form/Field'
import { invalidProps } from '@/components/form/invalidProps'
import { TimeInput } from '@/components/form/TimeInput'
import { Button } from '@/components/ui/button'
import { todayString } from '@/domain/date'
import { notifySaved } from '@/lib/notify'
import {
  getSleepDefaults,
  saveSleepDefaults,
  sleepDefaultsSchema,
  type SleepDefaults,
} from './sleepDefaults'
import { calculateSleepValues } from './sleepSchema'

export function SleepDefaultsForm({ childId, onSaved }: { childId: string; onSaved?: () => void }) {
  const [failed, setFailed] = useState(false)
  const [defaults] = useState(() => getSleepDefaults(childId))
  const { control, clearErrors, handleSubmit, setValue } = useForm<SleepDefaults>({
    resolver: zodResolver(sleepDefaultsSchema),
    defaultValues: defaults,
  })
  const { bedTime, wakeTime, napStart, napEnd } = useWatch({ control })
  const date = todayString()
  const night =
    bedTime && wakeTime ? calculateSleepValues({ date, bedTime, wakeTime, naps: [] }) : null
  const wakeNextDay = night?.wakeAt && !night.wakeAt.startsWith(date)

  function clearTimes(start: keyof SleepDefaults, end: keyof SleepDefaults) {
    setValue(start, '')
    setValue(end, '')
    clearErrors([start, end])
  }

  const onSubmit = handleSubmit((values) => {
    try {
      saveSleepDefaults(childId, values)
    } catch {
      setFailed(true)
      return
    }
    setFailed(false)
    notifySaved()
    onSaved?.()
  })

  return (
    <form
      onSubmit={(event) => {
        // 시트의 저장 이벤트가 뒤의 수면 기록 폼에 전달되지 않게 한다.
        event.stopPropagation()
        void onSubmit(event)
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <section
        aria-labelledby="default-night"
        className="flex flex-col gap-3 rounded-card border bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="default-night" className="flex items-center gap-2 font-bold">
            <Moon className="size-4.5 text-soft-text" aria-hidden />
            밤잠 <span className="text-[13px] font-normal text-muted-foreground">(선택)</span>
          </h2>
          {(bedTime || wakeTime) && (
            <Button
              type="button"
              variant="link"
              className="-my-2 min-h-11 text-[13px]"
              aria-label="밤잠 기본 시간 지우기"
              onClick={() => clearTimes('bedTime', 'wakeTime')}
            >
              지우기
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 items-start gap-2.5">
          <DefaultTimeField name="bedTime" label="잠든 시간" control={control} />
          <DefaultTimeField name="wakeTime" label="일어난 시간" control={control} />
        </div>
        {wakeNextDay && (
          <p className="text-[13px] text-muted-foreground">일어난 시간은 다음 날이에요</p>
        )}
      </section>

      <section
        aria-labelledby="default-nap"
        className="flex flex-col gap-3 rounded-card border bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="default-nap" className="flex items-center gap-2 font-bold">
            <Sun className="size-4.5 text-soft-text" aria-hidden />
            낮잠 <span className="text-[13px] font-normal text-muted-foreground">(선택)</span>
          </h2>
          {(napStart || napEnd) && (
            <Button
              type="button"
              variant="link"
              className="-my-2 min-h-11 text-[13px]"
              aria-label="낮잠 기본 시간 지우기"
              onClick={() => clearTimes('napStart', 'napEnd')}
            >
              지우기
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 items-start gap-2.5">
          <DefaultTimeField name="napStart" label="시작 시간" control={control} />
          <DefaultTimeField name="napEnd" label="종료 시간" control={control} />
        </div>
      </section>

      {failed && (
        <ErrorBanner message="이 브라우저에 기본 시간을 저장하지 못했어요. 다시 시도해 주세요" />
      )}
      <Button type="submit" size="lg">
        기본 시간 저장
      </Button>
    </form>
  )
}

function DefaultTimeField({
  name,
  label,
  control,
}: {
  name: keyof SleepDefaults
  label: string
  control: Control<SleepDefaults>
}) {
  const { field, fieldState } = useController({ control, name })
  const id = `sleep-default-${name}`
  const error = fieldState.error?.message

  return (
    <Field id={id} label={label} error={error}>
      <TimeInput {...field} id={id} {...invalidProps(id, error)} />
    </Field>
  )
}
