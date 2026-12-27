import { useEffect, useRef } from 'react'
import { RotateCw } from 'lucide-react'
import { t, tm } from '../i18n'
import type { Task, TaskStatus } from '../types'
import { Button, vars } from './controls'

export const statusLabel: Record<TaskStatus, string> = {
  waiting: '대기',
  running: '진행 중',
  done: '완료',
  failed: '실패',
}

/** 이전 값에서 새 값으로 숫자를 이어서 바꾼다. 다시 그리지 않고 텍스트만 갱신한다. */
export function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const from = shown.current
    const write = (n: number) => {
      shown.current = n
      node.textContent = String(Math.round(n))
    }
    if (from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      write(value)
      return
    }
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const passed = Math.min(1, (now - start) / 320)
      write(from + (value - from) * (1 - (1 - passed) ** 3))
      if (passed < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])

  return <span ref={ref} className="num" />
}

/** 고리 → 채워지는 호 → 체크 또는 엑스로 이어지는 상태 표시 */
export function StatusGlyph({ status, progress = 0 }: { status: TaskStatus; progress?: number }) {
  return (
    <svg
      className="glyph"
      data-status={status}
      data-unknown={(status === 'running' && progress === 0) || undefined}
      viewBox="0 0 20 20"
      width="20"
      height="20"
      aria-hidden="true"
      style={vars({ '--p': progress })}
    >
      <circle className="glyph-ring" cx="10" cy="10" r="8" />
      <circle className="glyph-arc" cx="10" cy="10" r="8" pathLength="1" />
      <circle className="glyph-fill" cx="10" cy="10" r="9" />
      <path className="glyph-check" d="M6.2 10.4l2.6 2.5 5-5.4" pathLength="1" />
      <path className="glyph-cross" d="M7.2 7.2l5.6 5.6M12.8 7.2l-5.6 5.6" />
    </svg>
  )
}

/** 작업 하나가 한 칸인 진행 막대. 디스크 파티션 막대와 같은 모양을 쓴다. */
export function QueueStrip({ tasks, label }: { tasks: Task[]; label: string }) {
  const done = tasks.filter((task) => task.status === 'done').length
  return (
    <div
      className="strip"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={tasks.length}
      aria-valuenow={done}
      aria-valuetext={t('{n}개 중 {done}개 완료', { n: tasks.length, done })}
    >
      {tasks.map((task, i) => (
        <span
          key={task.id}
          className="strip-cell"
          data-status={task.status}
          style={vars({ flexGrow: task.weight, '--p': task.progress, '--i': Math.min(i, 8) })}
        />
      ))}
    </div>
  )
}

interface TaskRowProps {
  task: Task
  index?: number
  onRetry?: (id: string) => void
}

export function TaskRow({ task, index = 0, onRetry }: TaskRowProps) {
  const running = task.status === 'running'
  return (
    <li className="task" data-status={task.status} style={vars({ '--i': Math.min(index, 8) })}>
      <StatusGlyph status={task.status} progress={task.progress} />
      <div className="task-main">
        <span className="task-title">{t(task.title)}</span>
        <span className="hint num">{t(task.detail)}</span>
      </div>
      <span className="task-state num" key={task.status}>
        {running && task.progress > 0 ? `${Math.round(task.progress * 100)}%` : t(statusLabel[task.status])}
      </span>
      {task.error && (
        <div className="task-error" role="alert">
          <p>
            <strong>{tm(task.error.reason)}</strong> {tm(task.error.action)}
          </p>
          <code translate="no">{task.error.code}</code>
          {onRetry && (
            <Button size="sm" onClick={() => onRetry(task.id)} aria-label={t('{title} 다시 시도', { title: t(task.title) })}>
              <RotateCw aria-hidden="true" className="icon-spin-hover" />
              {t('다시 시도')}
            </Button>
          )}
        </div>
      )}
      <span className="task-track" aria-hidden="true" style={vars({ '--p': task.progress })} />
    </li>
  )
}
