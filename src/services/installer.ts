import type { Task } from '../types'

/**
 * 화면이 실제 설치 기능과 만나는 지점.
 * 실제 기능을 연결할 때는 이 인터페이스를 구현해 state/SetupContext.tsx의 목업과 바꾸면 된다.
 * 실패는 core/taskQueue의 InstallError를 던져 알린다.
 */
export interface Installer {
  runTask(task: Task, onProgress: (progress: number) => void, signal: AbortSignal): Promise<void>
}
