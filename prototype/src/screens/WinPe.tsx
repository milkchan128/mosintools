import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { Button, vars } from '../components/controls'
import { DiskStrip } from '../components/DiskStrip'
import { Mark } from '../components/Mark'
import { Count, StatusGlyph, statusLabel } from '../components/progress'
import { windowsName } from '../core/buildTasks'
import { planErase, planResult } from '../core/diskPlan'
import { summarize } from '../core/taskQueue'
import { disks } from '../data/mock'
import { useSetup, useTasks } from '../state/SetupContext'

const BOOT_MS = 2200

/** 재부팅 이후의 전체 화면. 창 안의 메뉴는 없고, 지워지고 채워지는 디스크만 보여 준다. */
export function WinPe() {
  const { config, queues, enterPhase } = useSetup()
  const tasks = useTasks(queues.winpe)
  const [booting, setBooting] = useState(true)
  const heading = useRef<HTMLHeadingElement>(null)
  const { progress, current, failed, done, total } = summarize(tasks)
  const finished = total > 0 && done === total

  useEffect(() => {
    const timer = setTimeout(() => {
      setBooting(false)
      void queues.winpe.run()
    }, BOOT_MS)
    return () => clearTimeout(timer)
  }, [queues])

  useEffect(() => {
    if (!booting) heading.current?.focus({ preventScroll: true })
  }, [booting])

  useEffect(() => {
    if (!finished) return
    const timer = setTimeout(() => enterPhase('setup'), BOOT_MS)
    return () => clearTimeout(timer)
  }, [finished, enterPhase])

  if (booting) {
    return (
      <main className="winpe winpe-boot" id="main">
        <Mark size={80} />
        <p role="status">WinPE를 불러오는 중…</p>
      </main>
    )
  }

  const disk = disks.find((d) => d.id === config.diskId)!
  const format = tasks.find((t) => t.id === 'format')
  const copy = tasks.find((t) => t.id === 'copy')
  const formatted = format?.status === 'done'
  const title = finished
    ? '새 Windows로 다시 시작합니다'
    : failed
      ? '설치가 멈췄습니다'
      : current?.id === 'format'
        ? '디스크를 지우는 중'
        : `${windowsName(config)} 설치 중`

  return (
    <main className="winpe" id="main">
      <div className="winpe-inner">
        <p className="winpe-figure" aria-hidden="true">
          <Count value={progress * 100} />
          <span>%</span>
        </p>
        <h1 ref={heading} tabIndex={-1} className="swap-in" key={title}>
          {title}
        </h1>
        <p className="winpe-lead">
          {finished ? '잠시 후 앱과 드라이버 설치를 이어갑니다.' : '끝날 때까지 전원을 끄지 마세요.'}
        </p>
        <DiskStrip
          key={formatted ? 'result' : 'erase'}
          partitions={
            formatted ? planResult(disk, config.eraseScope) : planErase(disk, config.eraseScope)
          }
          wipe={format?.progress ?? 0}
          fill={copy?.progress ?? 0}
          label={`디스크 ${disk.index} 상태`}
          size="lg"
        />
        <ol className="winpe-tasks">
          {tasks.map((t, i) => (
            <li key={t.id} data-status={t.status} style={vars({ '--i': i })}>
              <StatusGlyph status={t.status} progress={t.progress} />
              <span className="task-title">{t.title}</span>
              <span className="hint" role={t.status === 'running' ? 'status' : undefined}>
                {t.error ? `${t.error.reason} ${t.error.action}` : statusLabel[t.status]}
              </span>
              {t.status === 'failed' && (
                <Button size="sm" onClick={() => void queues.winpe.retry([t.id])}>
                  <RotateCw aria-hidden="true" className="icon-spin-hover" />
                  다시 시도
                </Button>
              )}
            </li>
          ))}
        </ol>
        <p className="winpe-note">WinPE 단계를 흉내 낸 화면입니다. 실제 디스크는 바뀌지 않습니다.</p>
      </div>
    </main>
  )
}
