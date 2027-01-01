import { t, tx } from '../../i18n'
import { Button, vars } from '../../components/controls'
import { DiskStrip } from '../../components/DiskStrip'
import { selectedApps, windowsName } from '../../core/buildTasks'
import { effectiveScope, eraseSummary, partitionName, planErase, selectedDisk } from '../../core/diskPlan'
import { formatGb } from '../../core/format'
import { activePrefs, manualSteps, removedApps } from '../../core/unattend'
import { languageName } from '../../core/windowsImage'
import { driverModes } from '../../data/prefs'
import { useDevice } from '../../state/device'
import { useSetup } from '../../state/SetupContext'
import type { StepProps } from './Wizard'

export function StepReview({ goTo }: StepProps) {
  const { config, updateConfig } = useSetup()
  const { unknown } = useDevice()
  // 디스크를 고르지 못했으면 마법사가 이 단계를 열지 않는다.
  const disk = selectedDisk(config)!
  const scope = effectiveScope(disk, config.eraseScope)
  const plan = planErase(disk, scope)
  const { erased, usedGb } = eraseSummary(plan)
  const targets = erased.map(partitionName).join(', ') || t('빈 디스크')
  const prefs = activePrefs(config)
  const removed = removedApps(config)
  const manual = manualSteps(config)
  const account = !config.unattended
    ? t('계정은 설치 후 직접 만들기')
    : config.account === 'local'
      ? t('로컬 계정 {name}', { name: config.accountName.trim() })
      : t('Microsoft 계정으로 로그인')
  const apps = selectedApps(config)

  const rows = [
    {
      step: 1,
      term: 'Windows',
      value: windowsName(config),
      detail: `${languageName(config.language)}, ${config.iso?.fileName}`,
    },
    {
      step: 2,
      term: t('설치 방식'),
      value: manual.length ? t('일부는 직접 진행') : t('완전 무인 설치'),
      detail: manual.length
        ? t('직접 해야 하는 일: {steps}', { steps: manual.join(', ') })
        : t('재부팅한 뒤 바탕 화면이 나올 때까지 직접 누를 화면이 없습니다.'),
    },
    {
      step: 2,
      term: t('기본 설정'),
      value: t('{account}, PC 이름 {name}', { account, name: config.pcName.trim() || t('자동') }),
      detail: [
        ...prefs.map((item) => t(item.label)),
        ...(removed.length ? [t('기본 앱 {n}개 제외', { n: removed.length })] : []),
      ].join(', '),
    },
    {
      step: 3,
      term: t('앱'),
      value: apps.length ? t('{n}개', { n: apps.length }) : t('설치하지 않음'),
      detail: [
        ...(prefs.some((item) => item.key === 'blockEdge') && !apps.some((a) => a.category === 'browser')
          ? [t('Edge를 빼고 다른 브라우저를 고르지 않아 새 Windows에 웹 브라우저가 없습니다.')]
          : []),
        apps.map((a) => t(a.name)).join(', '),
      ].join(' '),
    },
    {
      step: 4,
      term: t('드라이버'),
      value: t(driverModes.find((m) => m.id === config.driverMode)!.title),
      detail: unknown.length ? t('확인이 필요한 장치 {n}개는 따로 확인해야 합니다.', { n: unknown.length }) : '',
    },
  ]

  return (
    <>
      <dl className="review">
        {rows.map((row, i) => (
          <div key={row.term} style={vars({ '--i': i })}>
            <dt>{row.term}</dt>
            <dd>
              {row.value}
              {row.detail && <span className="hint">{row.detail}</span>}
            </dd>
            <Button size="sm" variant="quiet" aria-label={t('{term} 수정', { term: row.term })} onClick={() => goTo(row.step)}>
              {t('수정')}
            </Button>
          </div>
        ))}
      </dl>

      <section className="block erase-box" aria-labelledby="erase-title">
        <div className="erase-head">
          <h2 id="erase-title">
            {t('디스크 {index}: {name}', { index: disk.index, name: disk.name })}
          </h2>
          <Button size="sm" variant="quiet" aria-label={t('디스크 수정')} onClick={() => goTo(5)}>
            {t('수정')}
          </Button>
        </div>
        <DiskStrip partitions={plan} label={t('삭제할 파티션')} size="lg" />
        <label className="ack">
          <input
            type="checkbox"
            className="check check-danger"
            name="acknowledged"
            checked={config.acknowledged}
            onChange={(e) => updateConfig({ acknowledged: e.target.checked })}
          />
          <span>
            {tx('{targets}의 자료 {size}가 삭제되고 되돌릴 수 없다는 것을 확인했습니다.', { targets: <strong>{targets}</strong>, size: <span className="num">{formatGb(usedGb)}</span> })}
          </span>
        </label>
        <p className="hint" id="start-hint" aria-live="polite">
          {config.acknowledged
            ? t('재설치 시작을 누르면 설치 파일부터 준비합니다. 재부팅 전까지는 취소할 수 있습니다.')
            : t('확인란을 선택하면 재설치를 시작할 수 있습니다.')}
        </p>
      </section>
    </>
  )
}
