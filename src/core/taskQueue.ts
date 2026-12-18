import type { Task, TaskError, TaskSpec } from '../types'

export class InstallError extends Error {
  readonly info: TaskError

  constructor(info: TaskError) {
    super(info.reason)
    this.info = info
  }
}

export type TaskRunner = (
  task: Task,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
) => Promise<boolean | void>

interface QueueOptions {
  runner: TaskRunner
  /** 앞 작업이 실패하면 멈출지 여부. 준비 단계는 순서가 중요해서 멈춘다. */
  stopOnError: boolean
  onSettled?: (task: Task) => void
}

const UNKNOWN_ERROR: TaskError = {
  reason: '알 수 없는 오류가 발생했습니다.',
  action: '로그를 확인한 뒤 다시 시도해 주세요.',
  code: 'MT-0000',
}

/** 작업을 하나씩 차례로 실행하고, 바뀐 상태를 구독자에게 알린다. React에 의존하지 않는다. */
export class TaskQueue {
  private tasks: Task[] = []
  private listeners = new Set<() => void>()
  private controller: AbortController | null = null
  private readonly options: QueueOptions

  constructor(options: QueueOptions) {
    this.options = options
  }

  getSnapshot = () => this.tasks

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** 진행 중이던 실행을 중단하고 새 목록으로 바꾼다. */
  load(specs: TaskSpec[]) {
    this.controller?.abort()
    this.controller = null
    this.commit(specs.map((spec) => ({ ...spec, status: 'waiting', progress: 0, attempts: 0 })))
  }

  retry(ids: string[]) {
    const targets = new Set(ids)
    this.commit(
      this.tasks.map((t) =>
        targets.has(t.id) && t.status === 'failed'
          ? { ...t, status: 'waiting', progress: 0, error: undefined }
          : t,
      ),
    )
    return this.run()
  }

  async run(): Promise<void> {
    if (this.controller) return
    const controller = new AbortController()
    this.controller = controller

    for (;;) {
      const next = this.tasks.find((t) => t.status === 'waiting')
      if (!next) break
      const current = this.patch(next.id, { status: 'running', attempts: next.attempts + 1 })
      try {
        const needsReboot = await this.options.runner(
          current,
          (progress) => {
            if (!controller.signal.aborted) this.patch(next.id, { progress })
          },
          controller.signal,
        )
        if (controller.signal.aborted) return
        this.settle(next.id, { status: 'done', progress: 1, needsReboot: needsReboot === true })
      } catch (error) {
        if (controller.signal.aborted) return
        const info = error instanceof InstallError ? error.info : UNKNOWN_ERROR
        this.settle(next.id, { status: 'failed', error: info })
        if (this.options.stopOnError) break
      }
    }
    this.controller = null
  }

  private settle(id: string, changes: Partial<Task>) {
    const task = this.patch(id, changes)
    this.options.onSettled?.(task)
  }

  private patch(id: string, changes: Partial<Task>): Task {
    this.commit(this.tasks.map((t) => (t.id === id ? { ...t, ...changes } : t)))
    return this.tasks.find((t) => t.id === id)!
  }

  private commit(tasks: Task[]) {
    this.tasks = tasks
    this.listeners.forEach((listener) => listener())
  }
}

export interface QueueSummary {
  total: number
  done: number
  failed: number
  progress: number
  current?: Task
  finished: boolean
}

export function summarize(tasks: Task[]): QueueSummary {
  const done = tasks.filter((t) => t.status === 'done').length
  const failed = tasks.filter((t) => t.status === 'failed').length
  const weight = tasks.reduce((sum, t) => sum + t.weight, 0)
  const moved = tasks.reduce((sum, t) => sum + t.weight * t.progress, 0)
  return {
    total: tasks.length,
    done,
    failed,
    progress: weight ? moved / weight : 0,
    current: tasks.find((t) => t.status === 'running'),
    finished: done + failed === tasks.length,
  }
}
