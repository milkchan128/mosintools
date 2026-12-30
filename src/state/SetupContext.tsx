import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ReactNode } from 'react'
import { getLang, t, tm, useLang } from '../i18n'
import { keepsDrivers, prepareTasks, setupTasks, windowsName } from '../core/buildTasks'
import type { ResumeConfig } from '../core/buildTasks'
import { effectiveScope, selectedDisk } from '../core/diskPlan'
import { whenOnline } from '../core/network'
import { TaskQueue } from '../core/taskQueue'
import { buildUnattend, layeredDriver, refreshesDesktop } from '../core/unattend'
import { defaultConfigFor, followLanguage } from '../data/prefs'
import { api, errorText, runTask } from '../services/api'
import type { SavedLog } from '../services/api'
import { track } from '../services/telemetry'
import type { LogEntry, LogLevel, Phase, SetupConfig, Task } from '../types'
import { loadDetails, loadDisks } from './device'

interface Queues {
  prepare: TaskQueue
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
  startPrepare: () => Promise<void>
  /** 준비한 것을 되돌리는 중인지 */
  cleaning: boolean
  /** 준비한 파일을 지우고 디스크를 원래대로 되돌린다. 실패하면 이유를 돌려준다. */
  cleanUp: () => Promise<string | undefined>
  finishSetup: () => Promise<void>
  /** 새 Windows를 설정하는 애니메이션이 화면 전체를 덮고 있는지 */
  covered: boolean
  setCovered: (covered: boolean) => void
  /** 새 Windows에서 인터넷이 연결되기를 기다리는 중인지 */
  offline: boolean
  queues: Queues
  logs: LogEntry[]
  log: (level: LogLevel, message: string) => void
  clearLogs: () => void
}

const SetupContext = createContext<SetupValue | null>(null)

interface ProviderProps {
  resume: ResumeConfig | null
  savedLogs: SavedLog[]
  children: ReactNode
}

export function SetupProvider({ resume, savedLogs, children }: ProviderProps) {
  const lang = useLang()
  const [config, setConfig] = useState<SetupConfig>(() => ({
    ...defaultConfigFor(lang),
    ...(resume && { appIds: resume.appIds, driverMode: resume.driverMode }),
  }))
  const [configLang, setConfigLang] = useState(lang)
  if (configLang !== lang) {
    setConfigLang(lang)
    setConfig(followLanguage(config, configLang, lang))
  }
  const [reached, setReached] = useState(1)
  const [phase, setPhase] = useState<Phase>(resume ? 'setup' : 'configure')
  const [cleaning, setCleaning] = useState(false)
  const [covered, setCovered] = useState(!!resume)
  const [offline, setOffline] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>(() =>
    savedLogs.map((entry, id) => ({ ...entry, id, at: new Date(entry.at) })),
  )
  const logId = useRef(savedLogs.length)

  const write = useCallback((level: LogLevel, message: string) => {
    const at = new Date()
    setLogs((list) => [...list, { id: logId.current++, at, level, message }].slice(-200))
    void api.appendLog({ at: at.toISOString(), level, message })
  }, [])

  const log = useCallback(
    (level: LogLevel, message: string) => {
      write(level, message)
      track({ kind: level === 'error' ? 'error' : 'log', level, message })
    },
    [write],
  )

  const [queues] = useState<Queues>(() => {
    const onSettled = (task: Task) => {
      // 드라이버의 ID는 봐도 무엇인지 알 수 없어 이름을 쓴다.
      const name = `${task.kind}:${task.kind === 'driver' ? task.title : task.target}`
      track({ kind: 'task', name, data: { ok: !task.error, attempts: task.attempts } })
      if (!task.error) return log('info', t('{title} 완료', { title: t(task.title) }))
      const { reason, code } = task.error
      write('error', t('{title} 실패: {reason} ({code})', { title: t(task.title), reason: tm(reason), code }))
      // 사용자의 언어와 상관없이 같은 오류끼리 묶이게 번역하지 않은 문구를 보낸다.
      track({ kind: 'error', level: 'error', name, code, message: reason })
    }
    return {
      prepare: new TaskQueue({ runner: runTask, onSettled, stopOnError: true }),
      setup: new TaskQueue({
        runner: whenOnline(runTask, { isOnline: api.isOnline, onWaiting: setOffline }),
        onSettled,
        stopOnError: false,
      }),
      manage: new TaskQueue({ runner: runTask, onSettled, stopOnError: false }),
    }
  })

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!resume) {
      loadDetails()
      return
    }
    log('info', t('새 Windows에서 앱과 드라이버 설치를 이어갑니다.'))
    queues.setup.load(setupTasks(resume))
    void queues.setup.run().then(loadDetails)
  }, [log, queues, resume])

  const updateConfig = useCallback((patch: Partial<SetupConfig>) => {
    setConfig((current) => {
      // 삭제 대상이 바뀌면 이전에 한 확인은 무효가 된다.
      const targetChanged =
        (patch.diskId !== undefined && patch.diskId !== current.diskId) ||
        (patch.eraseScope !== undefined && patch.eraseScope !== current.eraseScope)
      return { ...current, ...patch, ...(targetChanged ? { acknowledged: false } : {}) }
    })
  }, [])

  const startPrepare = useCallback(async () => {
    const disk = selectedDisk(config)
    if (!config.iso || !disk || disk.blocked || !config.acknowledged) return
    const { appIds, driverMode } = config
    await api.startPrepare({
      isoPath: config.iso.path,
      imageIndex: config.imageIndex,
      windowsName: windowsName(config),
      language: getLang(),
      diskId: disk.id,
      scope: effectiveScope(disk, config.eraseScope),
      keepDrivers: keepsDrivers(driverMode),
      layeredDriver: layeredDriver(config),
      unattendXml: buildUnattend(config, 'app'),
      resume: { appIds, driverMode, refreshDesktop: refreshesDesktop(config), language: getLang() } satisfies ResumeConfig,
    })
    queues.prepare.load(prepareTasks(config))
    setPhase('prepare')
    log('info', t('{windows} 재설치 준비를 시작했습니다.', { windows: windowsName(config) }))
    void queues.prepare.run()
  }, [config, log, queues])

  const cleanUp = useCallback(async () => {
    queues.prepare.load([])
    setCleaning(true)
    let reason: string | undefined
    try {
      await api.cancelPrepare()
      log('info', t('준비한 설치 파일을 지우고 디스크를 원래대로 되돌렸습니다.'))
    } catch (error) {
      reason = errorText(error)
      log('error', reason)
    }
    await loadDisks().catch((error: unknown) => log('error', t('디스크를 읽지 못했습니다. {reason}', { reason: errorText(error) })))
    // 디스크를 다시 읽었으므로 삭제 확인도 다시 받는다.
    setConfig((current) => ({ ...current, acknowledged: false }))
    setPhase('configure')
    setCleaning(false)
    return reason
  }, [log, queues])

  const finishSetup = useCallback(async () => {
    await api.finishResume()
    queues.setup.load([])
    setConfig(defaultConfigFor(getLang()))
    setReached(1)
    setPhase('configure')
    log('info', t('새 Windows 설정을 마쳤습니다.'))
    await loadDisks().catch(() => {})
  }, [log, queues])

  const reach = useCallback((step: number) => setReached((r) => Math.max(r, step)), [])
  const clearLogs = useCallback(() => {
    setLogs([])
    void api.clearLogs()
  }, [])

  const value = useMemo(
    () => ({
      config,
      updateConfig,
      reached,
      reach,
      phase,
      startPrepare,
      cleaning,
      cleanUp,
      finishSetup,
      covered,
      setCovered,
      offline,
      queues,
      logs,
      log,
      clearLogs,
    }),
    [config, updateConfig, reached, reach, phase, startPrepare, cleaning, cleanUp, finishSetup, covered, offline, queues, logs, log, clearLogs],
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
