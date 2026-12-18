import { OptionRow, SwitchRow, vars } from '../../components/controls'
import { UnknownDevices } from '../../components/UnknownDevices'
import { formatMb } from '../../core/format'
import { drivers } from '../../data/mock'
import { driverModes } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import type { DriverMode } from '../../types'

const planText: Record<DriverMode, string> = {
  auto: '새 버전 설치',
  backup: '현재 버전 복원',
  'windows-update': 'Windows가 선택',
  none: '설치 안 함',
}

export function StepDrivers() {
  const { config, updateConfig } = useSetup()
  const mode = config.driverMode
  return (
    <>
      <fieldset className="block">
        <legend>설치 방법</legend>
        <div className="option-list">
          {driverModes.map((m) => (
            <OptionRow
              key={m.id}
              name="driver-mode"
              checked={mode === m.id}
              onSelect={() => updateConfig({ driverMode: m.id })}
              title={m.title}
              description={m.description}
            />
          ))}
        </div>
        {(mode === 'auto' || mode === 'backup') && (
          <div className="row-list reveal">
            <SwitchRow
              label="네트워크 드라이버 먼저 설치"
              description="인터넷이 연결되어야 앱을 이어서 받을 수 있습니다."
              checked={config.networkFirst}
              onChange={(networkFirst) => updateConfig({ networkFirst })}
            />
          </div>
        )}
      </fieldset>

      <section className="block">
        <h2>이 PC에서 찾은 장치</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">장치</th>
                <th scope="col">현재 버전</th>
                <th scope="col">크기</th>
                <th scope="col">설치 계획</th>
              </tr>
            </thead>
            <tbody>
              {drivers.map((d, i) => (
                <tr key={d.id} style={vars({ '--i': i })}>
                  <th scope="row">
                    <span translate="no">{d.name}</span>
                    <span className="hint">{d.device}</span>
                  </th>
                  <td className="num">{d.installed}</td>
                  <td className="num">{formatMb(d.sizeMb)}</td>
                  <td>
                    <span className="swap-in" key={mode}>
                      {planText[mode]}
                      {mode === 'auto' && <span className="hint num">{d.version}</span>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <UnknownDevices />
    </>
  )
}
