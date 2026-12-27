import { Info } from 'lucide-react'
import { t } from '../../i18n'
import { OptionRow, Segmented, SelectField, SwitchRow, TextField } from '../../components/controls'
import { SettingsFile } from '../../components/SettingsFile'
import { manualSteps } from '../../core/unattend'
import {
  validateAccountName,
  validatePasswordConfirm,
  validatePcName,
  validateProductKey,
} from '../../core/validate'
import { koreanKeyboards, locales, timeZones } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import { DesktopPreview } from './DesktopPreview'
import { PrefGroups } from './PrefGroups'
import { UnattendFile } from './UnattendFile'
import type { StepProps } from './Wizard'

const translated = (options: { value: string; label: string }[]) =>
  options.map(({ value, label }) => ({ value, label: t(label) }))

export function StepSettings({ showErrors }: StepProps) {
  const { config, updateConfig } = useSetup()
  const steps = manualSteps(config)
  const local = config.account === 'local'

  return (
    <>
      <SettingsFile />
      <div className="with-aside">
        <div>
          <fieldset className="block">
            <legend>{t('설치 방식')}</legend>
            <div className="option-list">
              <OptionRow
                name="unattended"
                checked={config.unattended}
                onSelect={() => updateConfig({ unattended: true })}
                recommended
                title={t('무인 설치')}
                description={t('여기서 정한 계정, 지역, 개인정보 설정으로 처음 설정 화면을 건너뜁니다.')}
              />
              <OptionRow
                name="unattended"
                checked={!config.unattended}
                onSelect={() => updateConfig({ unattended: false })}
                title={t('처음 설정은 직접 하기')}
                description={t('계정과 지역은 새 Windows의 처음 화면에서 정합니다. 아래 세부 설정은 그대로 적용합니다.')}
              />
            </div>
            <p className="note unattend-status" aria-live="polite" data-tone={steps.length ? undefined : 'strong'}>
              <Info aria-hidden="true" />
              {steps.length
                ? t('설치 중에 직접 해야 하는 일: {steps}', { steps: steps.join(', ') })
                : t('재부팅한 뒤 바탕 화면이 나올 때까지 직접 누를 화면이 없습니다.')}
            </p>
            {config.unattended && local && (
              <p className="hint">
                {t('무선 인터넷만 쓰는 PC는 새 Windows가 켜진 뒤 MosinTools 화면에서 Wi-Fi를 고르면 이어서 설치합니다.')}
              </p>
            )}
          </fieldset>

          {config.unattended && (
            <section className="block">
              <h2>{t('계정')}</h2>
              <div className="field">
                <span className="field-label">{t('로그인 방식')}</span>
                <Segmented
                  label={t('로그인 방식')}
                  value={config.account}
                  options={[
                    { value: 'local', label: t('로컬 계정') },
                    { value: 'microsoft', label: t('Microsoft 계정') },
                  ]}
                  onChange={(account) => updateConfig({ account })}
                />
              </div>
              {local ? (
                <>
                  <div className="split">
                    <TextField
                      label={t('계정 이름')}
                      name="accountName"
                      value={config.accountName}
                      placeholder={t('예: minji…')}
                      hint={t('관리자 계정으로 만듭니다.')}
                      error={showErrors ? validateAccountName(config) : undefined}
                      onChange={(e) => updateConfig({ accountName: e.target.value })}
                    />
                    <div />
                    <TextField
                      label={t('비밀번호 (선택)')}
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      maxLength={127}
                      value={config.password}
                      hint={t('비워 두면 비밀번호 없이 만듭니다.')}
                      onChange={(e) => updateConfig({ password: e.target.value })}
                    />
                    {config.password && (
                      <TextField
                        label={t('비밀번호 확인')}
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
                    label={t('설치 직후 한 번 자동 로그인')}
                    description={t('앱과 드라이버 설치까지 이어집니다. 그다음부터는 평소처럼 로그인합니다.')}
                    checked={config.autoLogon}
                    onChange={(autoLogon) => updateConfig({ autoLogon })}
                  />
                </>
              ) : (
                <p className="hint unattend-status">
                  {t('Microsoft 계정은 보안상 미리 로그인해 둘 수 없습니다. 완전 무인으로 설치하려면 로컬 계정을 선택하세요.')}
                </p>
              )}
            </section>
          )}

          <section className="block">
            <h2>{t('PC 이름과 제품 키')}</h2>
            <div className="split">
              <TextField
                label={t('PC 이름 (선택)')}
                name="pcName"
                value={config.pcName}
                placeholder={t('예: MINJI-PC…')}
                hint={t('비워 두면 Windows가 자동으로 정합니다.')}
                error={
                  showErrors || config.pcName ? validatePcName(config.pcName, config.unattended && local ? config.accountName : '') : undefined
                }
                onChange={(e) => updateConfig({ pcName: e.target.value })}
              />
              <TextField
                label={t('제품 키 (선택)')}
                name="productKey"
                value={config.productKey}
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                hint={t('비워 두면 설치한 뒤 ‘정품 인증’ 탭에서 인증할 수 있습니다.')}
                error={showErrors ? validateProductKey(config.productKey) : undefined}
                onChange={(e) => updateConfig({ productKey: e.target.value })}
              />
            </div>
          </section>

          {config.unattended && (
            <section className="block">
              <h2>{t('지역과 키보드')}</h2>
              <div className="split">
                <SelectField
                  label={t('시간대')}
                  value={config.timeZone}
                  options={translated(timeZones)}
                  onChange={(timeZone) => updateConfig({ timeZone })}
                />
                <SelectField
                  label={t('날짜와 통화 형식')}
                  value={config.region}
                  options={translated(locales)}
                  onChange={(region) => updateConfig({ region })}
                />
                <SelectField
                  label={t('키보드 언어')}
                  value={config.keyboard}
                  options={translated(locales)}
                  onChange={(keyboard) => updateConfig({ keyboard })}
                />
                {config.keyboard === 'ko-KR' && (
                  <SelectField
                    label={t('한글 키보드 종류')}
                    value={config.koreanKeyboard}
                    options={translated(koreanKeyboards)}
                    onChange={(koreanKeyboard) => updateConfig({ koreanKeyboard })}
                  />
                )}
              </div>
            </section>
          )}

          <section className="block">
            <h2>{t('세부 설정')}</h2>
            <PrefGroups />
          </section>

          <UnattendFile />
        </div>
        <figure className="preview-wrap">
          <DesktopPreview config={config} />
          <figcaption className="hint">{t('화면, 탐색기, 작업 표시줄 설정을 바꾸면 여기에 바로 보입니다.')}</figcaption>
        </figure>
      </div>
    </>
  )
}
