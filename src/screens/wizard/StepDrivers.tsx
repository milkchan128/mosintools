import { t } from '../../i18n'
import { OptionRow, vars } from '../../components/controls'
import { UnknownDevices } from '../../components/UnknownDevices'
import { driverModes } from '../../data/prefs'
import { useDevice } from '../../state/device'
import { useSetup } from '../../state/SetupContext'
import type { DriverMode } from '../../types'

const planText: Record<DriverMode, string> = {
  auto: '그대로 넣고 새 버전 확인',
  backup: '그대로 넣기',
  'windows-update': 'Windows Update에서 받기',
  none: '설치 안 함',
}

export function StepDrivers() {
  const { config, updateConfig } = useSetup()
  const { drivers } = useDevice()
  const mode = config.driverMode
  return (
    <>
      <fieldset className="block">
        <legend>{t('설치 방법')}</legend>
        <div className="option-list">
          {driverModes.map((m) => (
            <OptionRow
              key={m.id}
              name="driver-mode"
              checked={mode === m.id}
              onSelect={() => updateConfig({ driverMode: m.id })}
              recommended={m.id === 'auto'}
              title={t(m.title)}
              description={t(m.description)}
            />
          ))}
        </div>
      </fieldset>

      <section className="block">
        <h2>{t('따로 설치한 드라이버')}</h2>
        <p className="block-lead">{t('Windows에 처음부터 들어 있던 드라이버는 목록에 나오지 않습니다.')}</p>
        {drivers.data?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('장치')}</th>
                  <th scope="col">{t('현재 버전')}</th>
                  <th scope="col">{t('설치 계획')}</th>
                </tr>
              </thead>
              <tbody>
                {drivers.data.map((d, i) => (
                  <tr key={d.id} style={vars({ '--i': Math.min(i, 8) })}>
                    <th scope="row">
                      <span translate="no">{d.name}</span>
                      <span className="hint">{d.provider}</span>
                    </th>
                    <td className="num">{d.version}</td>
                    <td>
                      <span className="swap-in" key={mode}>
                        {t(planText[mode])}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <p role="status">
              {drivers.error
                ? t('드라이버를 읽지 못했습니다. {error}', { error: drivers.error })
                : drivers.data
                  ? t('따로 설치한 드라이버가 없습니다.')
                  : t('드라이버를 읽고 있습니다.')}
            </p>
          </div>
        )}
      </section>

      <UnknownDevices />
    </>
  )
}
