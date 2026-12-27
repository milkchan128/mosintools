import { useEffect, useId, useRef } from 'react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ChevronDown, CircleAlert } from 'lucide-react'

type Vars = CSSProperties & Record<`--${string}`, string | number>
export const vars = (values: Vars) => values

interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger'
  size?: 'md' | 'sm'
}

export function Button({ variant = 'secondary', size = 'md', className = '', ...props }: ButtonProps) {
  return <button type="button" className={`btn btn-${variant} btn-${size} ${className}`} {...props} />
}

interface SwitchProps {
  label: string
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function SwitchRow({ label, description, checked, onChange }: SwitchProps) {
  const id = useId()
  return (
    <label className="switch-row" htmlFor={id}>
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {description && <span className="hint" id={`${id}-hint`}>{description}</span>}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        aria-describedby={description ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T, target: HTMLInputElement) => void
}

/** 선택 표시가 칸 사이를 미끄러지는 라디오 묶음. 화살표 키 이동은 네이티브 라디오가 처리한다. */
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const name = useId()
  const index = options.findIndex((o) => o.value === value)
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      style={vars({ '--count': options.length, '--index': Math.max(0, index) })}
    >
      <span className="segmented-thumb" aria-hidden="true" />
      {options.map((option) => (
        <label key={option.value} className="segmented-item">
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={(e) => onChange(option.value, e.target)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  )
}

interface OptionRowProps {
  name: string
  checked: boolean
  onSelect: () => void
  title: ReactNode
  description?: ReactNode
  aside?: ReactNode
  disabled?: boolean
  tone?: 'default' | 'danger'
}

export function OptionRow({
  name,
  checked,
  onSelect,
  title,
  description,
  aside,
  disabled,
  tone = 'default',
}: OptionRowProps) {
  return (
    <label className="option-row" data-tone={tone} data-disabled={disabled || undefined}>
      <input
        type="radio"
        className="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
      />
      <span className="option-text">
        <span className="option-title">{title}</span>
        {description && <span className="hint">{description}</span>}
      </span>
      {aside && <span className="option-aside">{aside}</span>}
    </label>
  )
}

interface FieldProps extends ComponentProps<'input'> {
  label: string
  hint?: string
  error?: string
}

export function TextField({ label, hint, error, ...props }: FieldProps) {
  const id = useId()
  return (
    <div className="field" data-invalid={error ? '' : undefined}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        className="input"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!error}
        aria-describedby={`${id}-msg`}
        {...props}
      />
      <span id={`${id}-msg`} className={error ? 'field-error' : 'hint'} aria-live="polite">
        {error && <CircleAlert aria-hidden="true" />}
        {error ?? hint}
      </span>
    </div>
  )
}

interface SelectProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

export function SelectField<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="select">
        <select id={id} name={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" />
      </span>
    </div>
  )
}

interface DialogProps {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  /** 없으면 확인 단추만 보여 주고, 바깥을 눌러도 닫힌다. */
  cancelLabel?: string
  size?: 'md' | 'lg' | 'xl'
  tone?: 'primary' | 'danger'
  /** 단추 줄 왼쪽에 둘 내용 */
  aside?: ReactNode
  /** 이어서 보는 창. 바깥을 눌러도 닫지 않고, 처음 초점을 확인 단추에 둔다. */
  keepOpen?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function Dialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  size = 'md',
  tone = 'primary',
  aside,
  keepOpen,
  onConfirm,
  onClose,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      if (keepOpen) dialog.querySelector<HTMLElement>('.dialog-actions > .btn:last-child')?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open, keepOpen])

  return (
    <dialog
      ref={ref}
      className={`dialog dialog-${size}`}
      aria-labelledby={titleId}
      closedby={cancelLabel || keepOpen ? 'closerequest' : 'any'}
      onClose={onClose}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="dialog-body">{children}</div>
      <div className="dialog-actions">
        {aside && <div className="dialog-aside">{aside}</div>}
        {cancelLabel && <Button onClick={onClose}>{cancelLabel}</Button>}
        <Button variant={tone} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
