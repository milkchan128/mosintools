import { InstallError } from '../core/taskQueue'
import type { FailureKey, TaskError } from '../types'
import type { Installer } from './installer'

export interface Scenario {
  speed: 1 | 4
  failures: Record<FailureKey, boolean>
}

const errors: Record<FailureKey, TaskError> = {
  copy: {
    reason: 'ISO 파일을 읽는 중에 드라이브 연결이 끊겼습니다.',
    action: 'ISO가 있는 드라이브가 연결되어 있는지 확인한 뒤 다시 시도해 주세요.',
    code: 'MT-1207',
  },
  app: {
    reason: '설치 파일을 받는 서버가 응답하지 않습니다.',
    action: '잠시 뒤에 다시 시도해 주세요.',
    code: 'MT-2104',
  },
  driver: {
    reason: '다른 설치 작업이 실행 중이라 드라이버를 설치하지 못했습니다.',
    action: '다른 설치 창을 닫고 다시 시도해 주세요.',
    code: 'MT-3018',
  },
}

const TICK = 120

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

/** 시간만 흐르게 하는 목업. 디스크, 네트워크, 레지스트리에는 접근하지 않는다. */
export function createMockInstaller(getScenario: () => Scenario): Installer {
  return {
    async runTask(task, onProgress, signal) {
      let progress = 0
      while (progress < 1) {
        await wait(TICK, signal)
        const { speed, failures } = getScenario()
        const step = ((TICK * speed) / task.duration) * (0.6 + Math.random() * 0.8)
        progress = Math.min(1, progress + step)
        onProgress(progress)
        // 첫 시도만 실패시켜, 다시 시도하면 성공하는 흐름을 확인할 수 있게 한다.
        if (task.failure && failures[task.failure] && task.attempts === 1 && progress > 0.6) {
          throw new InstallError(errors[task.failure])
        }
      }
    },
  }
}
