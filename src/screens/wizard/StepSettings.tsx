import { Segmented, SwitchRow, TextField } from '../../components/controls'
import { validateAccountName, validatePcName } from '../../core/validate'
import { prefGroups } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import { DesktopPreview } from './DesktopPreview'
import type { StepProps } from './Wizard'

export function StepSettings({ showErrors }: StepProps) {
  const { config, updateConfig } = useSetup()
  return (
    <div className="with-aside">
      <div>
        <section className="block">
          <h2>계정과 PC 이름</h2>
          <div className="field">
            <span className="field-label">로그인 방식</span>
            <Segmented
              label="로그인 방식"
              value={config.account}
              options={[
                { value: 'local', label: '로컬 계정' },
                { value: 'microsoft', label: 'Microsoft 계정' },
              ]}
              onChange={(account) => updateConfig({ account })}
            />
          </div>
          <div className="split">
            {config.account === 'local' ? (
              <TextField
                key="local"
                label="계정 이름"
                name="accountName"
                value={config.accountName}
                placeholder="예: minji…"
                hint="비밀번호는 처음 로그인한 뒤에 정합니다."
                error={showErrors ? validateAccountName(config) : undefined}
                onChange={(e) => updateConfig({ accountName: e.target.value })}
              />
            ) : (
              <p className="field note-inline" key="ms">
                새 Windows가 처음 켜질 때 Microsoft 계정으로 로그인합니다.
              </p>
            )}
            <TextField
              label="PC 이름 (선택)"
              name="pcName"
              value={config.pcName}
              placeholder="예: MINJI-PC…"
              hint="비워 두면 Windows가 자동으로 정합니다."
              error={showErrors || config.pcName ? validatePcName(config.pcName) : undefined}
              onChange={(e) => updateConfig({ pcName: e.target.value })}
            />
          </div>
        </section>

        {prefGroups.map((group) => (
          <section className="block" key={group.title}>
            <h2>{group.title}</h2>
            <div className="row-list">
              {group.items.map((item) => (
                <SwitchRow
                  key={item.key}
                  label={item.label}
                  description={item.description}
                  checked={config.prefs[item.key]}
                  onChange={(on) => updateConfig({ prefs: { ...config.prefs, [item.key]: on } })}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      <DesktopPreview prefs={config.prefs} />
    </div>
  )
}
