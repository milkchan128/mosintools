import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ReactNode } from 'react'
import { prepareTasks, setupTasks, windowsName, winpeTasks } from '../core/buildTasks'
import { TaskQueue } from '../core/taskQueue'
import { chooseIso } from '../core/windowsImage'
import { sampleIso } from '../data/mock'
import { defaultPrefs } from '../data/prefs'
import { createMockInstaller } from '../services/mockInstaller'
import type { Scenario } from '../services/mockInstaller'
import type { LogEntry, LogLevel, Phase, SetupConfig, Task } from '../types'

export const defaultConfig: SetupConfig = {
  iso: null,
  imageIndex: 0,
  language: 'ko-KR',
  unattended: true,
  account: 'local',
  accountName: 'user',
  password: '',
  passwordConfirm: '',
  autoLogon: true,
  pcName: '',
  productKey: '',
  timeZone: 'Korea Standard Time',
  region: 'ko-KR',
  keyboard: 'ko-KR',
  koreanKeyboard: '2',
  prefs: defaultPrefs,
  removeApps: [],
  appIds: ['chrome', 'kakaotalk', 'potplayer', 'bandizip'],
  driverMode: 'auto',
  networkFirst: true,
  diskId: 'disk0',
  eraseScope: 'windows',
  acknowledged: false,
}

interface Queues {
  prepare: TaskQueue
  winpe: TaskQueue
  setup: TaskQueue
  manage: TaskQueue
}

interface SetupValue {
  config: SetupConfig
  updateConfig: (patch: Partial<SetupConfig>) => void
  /** 지금까지 열어 본 가장 뒤 단계. 건너뛰지 못하게 막는 데 쓴다. */
  reached: number
  reach: (step: number) => void
  phase: Phase
  enterPhase: (phase: Phase) => void
  reset: () => void
  queues: Queues
  scenario: Scenario
  setScenario: (scenario: Scenario) => void
  logs: LogEntry[]
  log: (level: LogLevel, message: string) => void
  clearLogs: () => void
}

const SetupContext = createContext<SetupValue | null>(null)

const initialScenario: Scenario = {
  speed: 1,
  failures: { copy: true, app: true, driver: true },
}

function seedLogs(): LogEntry[] {
  const now = Date.now()
  return [
    { id: 1, at: new Date(now - 4200), level: 'info', message: 'MosinTools 0.1.0 프로토타입을 시작했습니다.' },
    { id: 2, at: new Date(now - 2600), level: 'info', message: 'PC 정보를 읽었습니다. (목업 데이터)' },
    { id: 3, at: new Date(now - 900), level: 'warn', message: '확인되지 않은 장치 2개가 있습니다.' },
  ]
}

export function SetupProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState(defaultConfig)
  const [reached, setReached] = useState(1)
  const [phase, setPhase] = useState<Phase>('configure')
  const [scenario, setScenarioState] = useState(initialScenario)
  const [logs, setLogs] = useState(seedLogs)
  const scenarioRef = useRef(scenario)
  const logId = useRef(3)

  const log = useCallback((level: LogLevel, message: string) => {
    const entry = { id: ++logId.current, at: new Date(), level, message }
    setLogs((list) => [...list, entry].slice(-200))
  }, [])

  const [queues] = useState<Queues>(() => {
    const runner = createMockInstaller(() => scenarioRef.current).runTask
    const onSettled = (task: Task) =>
      task.error
        ? log('error', `${task.title} 실패: ${task.error.reason} (${task.error.code})`)
        : log('info', `${task.title} 완료`)
    return {
      prepare: new TaskQueue({ runner, onSettled, stopOnError: true }),
      winpe: new TaskQueue({ runner, onSettled, stopOnError: true }),
      setup: new TaskQueue({ runner, onSettled, stopOnError: false }),
      manage: new TaskQueue({ runner, onSettled, stopOnError: false }),
    }
  })

  const setScenario = useCallback((next: Scenario) => {
    scenarioRef.current = next
    setScenarioState(next)
  }, [])

  const updateConfig = useCallback((patch: Partial<SetupConfig>) => {
    setConfig((current) => {
      // 삭제 대상이 바뀌면 이전에 한 확인은 무효가 된다.
      const targetChanged =
        (patch.diskId !== undefined && patch.diskId !== current.diskId) ||
        (patch.eraseScope !== undefined && patch.eraseScope !== current.eraseScope)
      return { ...current, ...patch, ...(targetChanged ? { acknowledged: false } : {}) }
    })
  }, [])

  const enterPhase = useCallback(
    (next: Phase) => {
      for (const key of ['prepare', 'winpe', 'setup'] as const) queues[key].load([])
      setPhase(next)
      if (next === 'configure') return
      // 프로토타입 패널에서 ISO 없이 설치 화면을 바로 열면 예시로 채운다.
      const target = config.iso ? config : { ...config, ...chooseIso(sampleIso) }
      setConfig(target)
      if (next === 'prepare') {
        queues.prepare.load(prepareTasks(target))
        log('info', `${windowsName(target)} 재설치 준비를 시작했습니다.`)
        void queues.prepare.run()
      } else if (next === 'winpe') {
        queues.winpe.load(winpeTasks)
        log('info', 'WinPE 단계로 넘어갔습니다. (시뮬레이션)')
      } else if (next === 'setup') {
        queues.setup.load(setupTasks(target))
        log('info', '새 Windows에서 앱과 드라이버 설치를 이어갑니다. (시뮬레이션)')
        void queues.setup.run()
      }
    },
    [config, log, queues],
  )

  const reset = useCallback(() => {
    Object.values(queues).forEach((queue) => queue.load([]))
    setConfig(defaultConfig)
    setReached(1)
    setPhase('configure')
  }, [queues])

  const reach = useCallback((step: number) => setReached((r) => Math.max(r, step)), [])
  const clearLogs = useCallback(() => setLogs([]), [])

  const value = useMemo(
    () => ({
      config,
      updateConfig,
      reached,
      reach,
      phase,
      enterPhase,
      reset,
      queues,
      scenario,
      setScenario,
      logs,
      log,
      clearLogs,
    }),
    [config, updateConfig, reached, reach, phase, enterPhase, reset, queues, scenario, setScenario, logs, log, clearLogs],
  )
  return <SetupContext value={value}>{children}</SetupContext>
}

export function useSetup() {
  const value = useContext(SetupContext)
  if (!value) throw new Error('SetupProvider 안에서만 사용할 수 있습니다.')
  return value
}

/** 큐의 작업 목록을 구독한다. 진행률이 바뀔 때 이 훅을 쓴 컴포넌트만 다시 그린다. */
export function useTasks(queue: TaskQueue): Task[] {
  return useSyncExternalStore(queue.subscribe, queue.getSnapshot)
}
