import { InstallError } from './taskQueue'
import type { TaskRunner } from './taskQueue'
import type { Task } from '../types'

/** packages.rs가 인터넷이 없을 때 돌려주는 코드 */
const OFFLINE = 'MT-2101'
const INTERVAL = 1000
/** 랜선처럼 금방 잡히는 PC에서 안내가 깜빡이지 않게 기다리는 시간(ms) */
const GRACE = 1500

const needsNetwork = ({ kind, target }: Task) =>
  kind === 'app' || kind === 'driver' || target === 'network' || target === 'driver-update'

interface Options {
  isOnline: () => Promise<boolean>
  /** 사용자가 인터넷을 연결해야 하는 동안 true */
  onWaiting: (waiting: boolean) => void
}

/** 인터넷이 필요한 작업은 연결된 뒤에만 실행한다. 도중에 끊겨 실패하면 다시 연결되기를 기다렸다가 재시도한다. */
export function whenOnline(run: TaskRunner, { isOnline, onWaiting }: Options): TaskRunner {
  const online = () => isOnline().catch(() => false)

  const connected = async (signal: AbortSignal) => {
    const start = Date.now()
    try {
      while (!signal.aborted && !(await online())) {
        if (Date.now() - start >= GRACE && !signal.aborted) onWaiting(true)
        await new Promise((resolve) => setTimeout(resolve, INTERVAL))
      }
    } finally {
      onWaiting(false)
    }
  }

  return async (task, onProgress, signal) => {
    if (!needsNetwork(task)) return run(task, onProgress, signal)
    for (;;) {
      await connected(signal)
      if (signal.aborted) return
      try {
        return await run(task, onProgress, signal)
      } catch (error) {
        const offline = error instanceof InstallError && error.info.code === OFFLINE
        if (!offline && (await online())) throw error
      }
    }
  }
}
