import { ChevronDown, Info } from 'lucide-react'
import { OptionRow, Segmented, SelectField, SwitchRow, TextField } from '../../components/controls'
import { isAvailable, manualSteps } from '../../core/unattend'
import {
  validateAccountName,
  validatePasswordConfirm,
  validatePcName,
  validateProductKey,
} from '../../core/validate'
import { builtInApps, koreanKeyboards, locales, prefGroups, timeZones } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import { DesktopPreview } from './DesktopPreview'
import { UnattendFile } from './UnattendFile'
import type { StepProps } from './Wizard'

export function StepSettings({ showErrors }: StepProps) {
  const { config, updateConfig } = useSetup()
  const steps = manualSteps(config)
  const local = config.account === 'local'

  const toggleApp = (id: string) =>
    updateConfig({
      removeApps: config.removeApps.includes(id)
        ? config.removeApps.filter((a) => a !== id)
        : [...config.removeApps, id],
    })

  return (
    <div className="with-aside">
      <div>
        <fieldset className="block">
          <legend>설치 방식</legend>
          <div className="option-list">
            <OptionRow
              name="unattended"
              checked={config.unattended}
              onSelect={() => updateConfig({ unattended: true })}
              title="무인 설치"
              description="여기서 정한 계정, 지역, 개인정보 설정으로 처음 설정 화면을 건너뜁니다."
            />
            <OptionRow
              name="unattended"
              checked={!config.unattended}
              onSelect={() => updateConfig({ unattended: false })}
              title="처음 설정은 직접 하기"
              description="계정과 지역은 새 Windows의 처음 화면에서 정합니다. 아래 세부 설정은 그대로 적용합니다."
            />
          </div>
          <p className="note unattend-status" aria-live="polite" data-tone={steps.length ? undefined : 'strong'}>
            <Info aria-hidden="true" />
            {steps.length
              ? `설치 중에 직접 해야 하는 일: ${steps.join(', ')}`
              : '재부팅한 뒤 바탕 화면이 나올 때까지 직접 누를 화면이 없습니다.'}
          </p>
          {config.unattended && local && (
            <p className="hint">
              무선 인터넷만 쓰는 PC는 바탕 화면이 나온 뒤 Wi-Fi에 연결해야 앱 설치를 이어갑니다.
            </p>
          )}
        </fieldset>

        {config.unattended && (
          <section className="block">
            <h2>계정</h2>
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
            {local ? (
              <>
                <div className="split">
                  <TextField
                    label="계정 이름"
                    name="accountName"
                    value={config.accountName}
                    placeholder="예: minji…"
                    hint="관리자 계정으로 만듭니다."
                    error={showErrors ? validateAccountName(config) : undefined}
                    onChange={(e) => updateConfig({ accountName: e.target.value })}
                  />
                  <div />
                  <TextField
                    label="비밀번호 (선택)"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    maxLength={127}
                    value={config.password}
                    hint="비워 두면 비밀번호 없이 만듭니다."
                    onChange={(e) => updateConfig({ password: e.target.value })}
                  />
                  {config.password && (
                    <TextField
                      label="비밀번호 확인"
                      name="passwordConfirm"
                      type="password"
                      autoComplete="new-password"
                      maxLength={127}
                      value={config.passwordConfirm}
                      error={
                        showErrors || config.passwordConfirm ? validatePasswordConfirm(config) : undefined
                      }
                      onChange={(e) => updateConfig({ passwordConfirm: e.target.value })}
                    />
                  )}
                </div>
                <SwitchRow
                  label="설치 직후 한 번 자동 로그인"
                  description="앱과 드라이버 설치까지 이어집니다. 그다음부터는 평소처럼 로그인합니다."
                  checked={config.autoLogon}
                  onChange={(autoLogon) => updateConfig({ autoLogon })}
                />
              </>
            ) : (
              <p className="hint unattend-status">
                Microsoft 계정은 보안상 미리 로그인해 둘 수 없습니다. 완전 무인으로 설치하려면 로컬 계정을 선택하세요.
              </p>
            )}
          </section>
        )}

        <section className="block">
          <h2>PC 이름과 제품 키</h2>
          <div className="split">
            <TextField
              label="PC 이름 (선택)"
              name="pcName"
              value={config.pcName}
              placeholder="예: MINJI-PC…"
              hint="비워 두면 Windows가 자동으로 정합니다."
              error={
                showErrors || config.pcName ? validatePcName(config.pcName, config.unattended && local ? config.accountName : '') : undefined
              }
              onChange={(e) => updateConfig({ pcName: e.target.value })}
            />
            <TextField
              label="제품 키 (선택)"
              name="productKey"
              value={config.productKey}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
              hint="비워 두면 설치 후 Windows 설정에서 인증합니다."
              error={showErrors ? validateProductKey(config.productKey) : undefined}
              onChange={(e) => updateConfig({ productKey: e.target.value })}
            />
          </div>
        </section>

        {config.unattended && (
          <section className="block">
            <h2>지역과 키보드</h2>
            <div className="split">
              <SelectField
                label="시간대"
                value={config.timeZone}
                options={timeZones}
                onChange={(timeZone) => updateConfig({ timeZone })}
              />
              <SelectField
                label="날짜와 통화 형식"
                value={config.region}
                options={locales}
                onChange={(region) => updateConfig({ region })}
              />
              <SelectField
                label="키보드 언어"
                value={config.keyboard}
                options={locales}
                onChange={(keyboard) => updateConfig({ keyboard })}
              />
              {config.keyboard === 'ko-KR' && (
                <SelectField
                  label="한글 키보드 종류"
                  value={config.koreanKeyboard}
                  options={koreanKeyboards}
                  onChange={(koreanKeyboard) => updateConfig({ koreanKeyboard })}
                />
              )}
            </div>
          </section>
        )}

        <section className="block">
          <h2>세부 설정</h2>
          {prefGroups.map((group, i) => {
            const items = group.items.filter((item) => isAvailable(item, config))
            const on = items.filter((item) => config.prefs[item.key]).length
            return (
              <details className="pref-group" key={group.title} open={i === 0}>
                <summary>
                  <span className="pref-title">{group.title}</span>
                  <span className="hint num">
                    {items.length}개 중 {on}개 켬
                  </span>
                  <ChevronDown aria-hidden="true" />
                </summary>
                <div className="row-list">
                  {items.map((item) => (
                    <SwitchRow
                      key={item.key}
                      label={item.label}
                      description={item.description}
                      checked={config.prefs[item.key]}
                      onChange={(value) => updateConfig({ prefs: { ...config.prefs, [item.key]: value } })}
                    />
                  ))}
                </div>
              </details>
            )
          })}
          <details className="pref-group">
            <summary>
              <span className="pref-title">설치하지 않을 기본 앱</span>
              <span className="hint num">{config.removeApps.length}개 선택</span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <p className="hint">고른 앱은 새 Windows에서 빠집니다. 필요하면 Microsoft Store에서 다시 받을 수 있습니다.</p>
            <div className="chips">
              {builtInApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  className="chip"
                  aria-pressed={config.removeApps.includes(app.id)}
                  onClick={() => toggleApp(app.id)}
                >
                  {app.name}
                </button>
              ))}
            </div>
          </details>
        </section>

        <UnattendFile />
      </div>
      <figure className="preview-wrap">
        <DesktopPreview config={config} />
        <figcaption className="hint">화면, 탐색기, 작업 표시줄 설정을 바꾸면 여기에 바로 보입니다.</figcaption>
      </figure>
    </div>
  )
}
