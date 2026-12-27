import type { ReactNode } from 'react'
import { ArrowRight, BadgeCheck, ChevronRight, MonitorDown, Package } from 'lucide-react'
import { t } from '../i18n'
import { DiskStrip } from '../components/DiskStrip'
import { NavLink } from '../components/Sidebar'
import { planReplaceWindows } from '../core/diskPlan'
import { useDevice } from '../state/device'
import { useSetup } from '../state/SetupContext'
import type { Screen } from '../state/UiContext'

/** 앱과 드라이버 업데이트 수. 확인이 끝나기 전에는 숫자를 보여 주지 않는다. */
function useUpdateText() {
  const { packages, driverUpdates } = useDevice()
  if (packages.error || driverUpdates.error) return t('확인하지 못함')
  if (!packages.data || !driverUpdates.data) return t('확인하는 중')
  const apps = Object.values(packages.data).filter((p) => p.available).length
  return t('업데이트 {n}개', { n: apps + driverUpdates.data.length })
}

export function Home() {
  const { phase } = useSetup()
  const { pc, disks } = useDevice()
  const updates = useUpdateText()
  const disk = disks.find((d) => d.isCurrentSystem)
  const others = disk?.partitions.filter((p) => p.role === 'data' && p.letter).map((p) => p.letter)
  const jobs: { screen: Screen; icon: ReactNode; title: string; when: string; note?: string }[] = [
    {
      screen: 'reinstall',
      icon: <MonitorDown aria-hidden="true" />,
      title: t('Windows 재설치'),
      when: t('PC가 느려졌거나 오류가 잦을 때 USB 없이 처음 상태로 되돌립니다. 앱과 드라이버까지 이어서 설치합니다.'),
    },
    {
      screen: 'manage',
      icon: <Package aria-hidden="true" />,
      title: t('드라이버 및 앱'),
      when: t('Windows는 그대로 두고 필요한 앱과 드라이버만 한 번에 설치하거나 업데이트합니다.'),
      note: updates,
    },
    {
      screen: 'activation',
      icon: <BadgeCheck aria-hidden="true" />,
      title: t('정품 인증'),
      when: t('Windows를 인증하라는 문구가 보일 때 상태를 확인하고 가지고 있는 제품 키로 인증합니다.'),
    },
  ]
  const facts: [string, string][] = [
    [t('장치 이름'), pc.deviceName],
    [t('프로세서'), pc.processor],
    ['Windows', `${pc.windows} (${pc.build})`],
    [t('메모리'), pc.memory],
    [t('부팅 방식'), pc.uefi ? (pc.secureBoot ? t('UEFI, 보안 부팅 켜짐') : t('UEFI, 보안 부팅 꺼짐')) : t('레거시(BIOS)')],
    [t('그래픽'), pc.graphics || t('확인되지 않음')],
  ]
  return (
    <div className="page home">
      <header className="page-head">
        <h1>{t('무엇을 할까요?')}</h1>
        <p>{t('하려는 일을 고르면 필요한 내용을 단계마다 안내합니다.')}</p>
      </header>

      <ul className="panel jobs">
        {jobs.map(({ screen, icon, title, when, note }) => {
          const main = screen === 'reinstall'
          return (
            <li key={screen}>
              <NavLink screen={screen} className="job-row">
                {icon}
                <span className="job-text">
                  <span className="job-name">{title}</span>
                  <span className="hint">{when}</span>
                </span>
                {note && <span className="job-note num">{note}</span>}
                {main ? (
                  <span className="btn btn-primary btn-md">
                    {phase === 'configure' ? t('시작하기') : t('진행 상태 보기')}
                    <ArrowRight aria-hidden="true" />
                  </span>
                ) : (
                  <ChevronRight aria-hidden="true" className="icon-nudge" />
                )}
              </NavLink>
            </li>
          )
        })}
      </ul>

      {disk && (
        <section className="block" aria-labelledby="disk-title" data-tour="disk">
          <h2 id="disk-title">{t('재설치한 뒤의 디스크')}</h2>
          <p className="block-lead">
            {others?.length
              ? t('C:만 새로 설치하면 {drives}에 있는 자료는 그대로 남습니다.', { drives: others.join(', ') })
              : t('C:만 새로 설치하며 다른 디스크는 바뀌지 않습니다.')}
          </p>
          <DiskStrip
            partitions={planReplaceWindows(disk)}
            label={t('C:만 새로 설치했을 때의 디스크. C:에는 새 Windows가 들어가고 나머지는 그대로 남습니다.')}
          />
        </section>
      )}

      <section className="block" aria-labelledby="pc-title">
        <h2 id="pc-title">{t('이 PC')}</h2>
        <dl className="panel facts">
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
