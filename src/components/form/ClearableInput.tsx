import { useImperativeHandle, useRef, type ComponentProps } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** 한 줄 입력을 지운 뒤에도 같은 칸에서 계속 입력할 수 있게 한다. */
export function ClearableInput({
  ref,
  className,
  inputClassName,
  type,
  value,
  clearLabel,
  onClear,
  disabled,
  readOnly,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'defaultValue'> & {
  value: string
  clearLabel: string
  onClear: () => void
  inputClassName?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => input.current!, [])
  const showClear = value.length > 0 && !disabled && !readOnly

  return (
    <div className={cn('relative flex min-w-0', className)}>
      <Input
        {...props}
        ref={input}
        type={type}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        className={cn(
          inputClassName,
          type === 'search' && '[&::-webkit-search-cancel-button]:hidden',
          showClear && 'pr-12 focus-visible:pr-12 aria-invalid:pr-12',
        )}
      />
      {showClear && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          className="absolute inset-y-0 right-0.5 my-auto hover:bg-transparent disabled:hidden"
          onPointerDown={(event) => {
            if (document.activeElement === input.current) event.preventDefault()
          }}
          onClick={() => {
            input.current?.focus({ preventScroll: true })
            onClear()
          }}
        >
          <X className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  )
}
