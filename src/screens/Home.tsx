import { ArrowRight, ChevronRight, Package } from 'lucide-react'
import { DiskStrip } from '../components/DiskStrip'
import { Mark } from '../components/Mark'
import { NavLink } from '../components/Sidebar'
import { planResult } from '../core/diskPlan'
import { apps, disks, drivers, pcInfo } from '../data/mock'
import { useSetup } from '../state/SetupContext'

const updates = [...apps, ...drivers].filter((i) => i.installed && i.installed !== i.version).length

const facts: [string, string][] = [
  ['Windows', `${pcInfo.windows} (${pcInfo.build})`],
  ['장치 이름', pcInfo.deviceName],
  ['프로세서', pcInfo.processor],
  ['메모리', pcInfo.memory],
  ['그래픽', pcInfo.graphics],
  ['부팅 방식', pcInfo.firmware],
]

export function Home() {
  const { phase } = useSetup()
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
              ISO 파일과 앱을 고르면 재부팅 후 설치가 이어집니다. 어디를 지울지는 시작하기 전에 직접 확인합니다.
            </p>
          </div>
          <NavLink screen="reinstall" className="btn btn-primary btn-md">
            {phase === 'configure' ? '재설치 설정하기' : '진행 상태 보기'}
            <ArrowRight aria-hidden="true" className="icon-nudge" />
          </NavLink>
        </div>
        <div className="hero-disk">
          <DiskStrip
            partitions={planResult(disks[0], 'windows')}
            label="재설치 후 디스크 예시. C:에는 새 Windows가 들어가고 D:는 그대로 남습니다."
            size="lg"
          />
          <p className="hint">C:만 새로 설치하면 D:에 있는 자료는 그대로 남습니다.</p>
        </div>
      </section>

      <NavLink screen="manage" className="home-link">
        <Package aria-hidden="true" />
        <span className="home-link-text">
          <span className="home-link-title">드라이버 및 앱 관리</span>
          <span className="hint">재설치하지 않고 필요한 항목만 설치하거나 업데이트합니다.</span>
        </span>
        <span className="home-link-meta num">업데이트 {updates}개</span>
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
