import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft, Moon, Sun } from 'lucide-react'
import { useController, useForm, useWatch, type Control } from 'react-hook-form'
import { Link } from 'react-router'
import { ErrorBanner } from '@/components/ErrorBanner'
import { Page } from '@/components/Page'
import { Field } from '@/components/form/Field'
import { invalidProps } from '@/components/form/invalidProps'
import { TimeInput } from '@/components/form/TimeInput'
import { Button } from '@/components/ui/button'
import { todayString } from '@/domain/date'
import { notifySaved } from '@/lib/notify'
import { useChild } from '@/lib/useChild'
import {
  getSleepDefaults,
  saveSleepDefaults,
  sleepDefaultsSchema,
  type SleepDefaults,
} from './sleepDefaults'
import { calculateSleepValues } from './sleepSchema'

export function SleepDefaultsPage() {
  const { data: child } = useChild()

  return (
    <div className="mx-auto max-w-144">
      <Page
        title="수면 기본 시간"
        description="이 브라우저에서 자주 쓰는 시간을 저장해 두고 수면 기록에서 불러오세요."
        toolbar={
          <Link
            to="/settings"
            className="mb-2 flex h-11 w-fit items-center gap-1 rounded-input text-sm font-bold text-soft-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <ChevronLeft className="size-4.5" aria-hidden />
            설정
          </Link>
        }
      >
        {child && <SleepDefaultsForm key={child.id} childId={child.id} />}
      </Page>
    </div>
  )
}

function SleepDefaultsForm({ childId }: { childId: string }) {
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
      setFailed(false)
      notifySaved()
    } catch {
      setFailed(true)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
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
