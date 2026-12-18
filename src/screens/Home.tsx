import { ArrowRight, ChevronRight, Package } from 'lucide-react'
import { DiskStrip } from '../components/DiskStrip'
import { Mark } from '../components/Mark'
import { NavLink } from '../components/Sidebar'
import { planReplaceWindows } from '../core/diskPlan'
import { useDevice } from '../state/device'
import { useSetup } from '../state/SetupContext'

/** 앱과 드라이버 업데이트 수. 확인이 끝나기 전에는 숫자를 보여 주지 않는다. */
function useUpdateText() {
  const { packages, driverUpdates } = useDevice()
  if (packages.error || driverUpdates.error) return '확인하지 못함'
  if (!packages.data || !driverUpdates.data) return '확인하는 중'
  const apps = Object.values(packages.data).filter((p) => p.available).length
  return `업데이트 ${apps + driverUpdates.data.length}개`
}

export function Home() {
  const { phase } = useSetup()
  const { pc, disks } = useDevice()
  const updates = useUpdateText()
  const disk = disks.find((d) => d.isCurrentSystem)
  const others = disk?.partitions.filter((p) => p.role === 'data' && p.letter).map((p) => p.letter)
  const facts: [string, string][] = [
    ['Windows', `${pc.windows} (${pc.build})`],
    ['장치 이름', pc.deviceName],
    ['프로세서', pc.processor],
    ['메모리', pc.memory],
    ['그래픽', pc.graphics || '확인되지 않음'],
    ['부팅 방식', pc.firmware],
  ]
  return (
    <div className="page home">
      <header className="home-head">
        <h1 translate="no">
          <Mark size={48} />
          MosinTools
        </h1>
        <p>USB 없이 Windows를 다시 설치하고, 쓰던 앱과 드라이버까지 이어서 설치합니다.</p>
      </header>

      <section className="hero" aria-labelledby="reinstall-title">
        <div className="hero-text">
          <div>
            <h2 id="reinstall-title">Windows 재설치</h2>
            <p>
              Windows와 앱을 고르면 재부팅 후 설치가 이어집니다. 어디를 지울지는 시작하기 전에 직접 확인합니다.
            </p>
          </div>
          <NavLink screen="reinstall" className="btn btn-primary btn-md">
            {phase === 'configure' ? '재설치 설정하기' : '진행 상태 보기'}
            <ArrowRight aria-hidden="true" className="icon-nudge" />
          </NavLink>
        </div>
        {disk && (
          <div className="hero-disk">
            <DiskStrip
              partitions={planReplaceWindows(disk)}
              label="C:만 새로 설치했을 때의 디스크. C:에는 새 Windows가 들어가고 나머지는 그대로 남습니다."
              size="lg"
            />
            <p className="hint">
              {others?.length
                ? `C:만 새로 설치하면 ${others.join(', ')}에 있는 자료는 그대로 남습니다.`
                : 'C:만 새로 설치하며 다른 디스크는 바뀌지 않습니다.'}
            </p>
          </div>
        )}
      </section>

      <NavLink screen="manage" className="home-link">
        <Package aria-hidden="true" />
        <span className="home-link-text">
          <span className="home-link-title">드라이버 및 앱 관리</span>
          <span className="hint">재설치하지 않고 필요한 항목만 설치하거나 업데이트합니다.</span>
        </span>
        <span className="home-link-meta num">{updates}</span>
        <ChevronRight aria-hidden="true" className="icon-nudge" />
      </NavLink>

      <section className="home-pc" aria-labelledby="pc-title">
        <h2 id="pc-title">이 PC</h2>
        <dl className="facts">
          {facts.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
