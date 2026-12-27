import { useState } from 'react'
import { open as chooseFile, save as chooseTarget } from '@tauri-apps/plugin-dialog'
import { readSettings, SETTINGS_FILE_NAME, writeSettings } from '../core/settingsFile'
import type { SavedSettings } from '../core/settingsFile'
import { api, errorText } from '../services/api'
import { useSetup } from '../state/SetupContext'
import { useUi } from '../state/UiContext'
import { Button, Dialog } from './controls'

const filters = [{ name: 'MosinTools 설정', extensions: ['json'] }]

/** 재설치에서 고른 내용을 파일로 저장하고 불러온다. */
export function SettingsFile() {
  const { config, updateConfig, log, phase } = useSetup()
  const { notify } = useUi()
  const [loaded, setLoaded] = useState<{ settings: SavedSettings; missingApps: number }>()
  const [open, setOpen] = useState(false)

  const fail = (what: string, error: unknown) => {
    const message = `${what} ${errorText(error)}`
    log('error', message)
    notify(message)
  }

  const save = async () => {
    try {
      const path = await chooseTarget({ defaultPath: SETTINGS_FILE_NAME, filters })
      if (!path) return
      await api.saveSettings(path, writeSettings(config))
      log('info', `${path}에 설정을 저장했습니다.`)
      notify('설정을 저장했습니다.')
    } catch (error) {
      fail('설정을 저장하지 못했습니다.', error)
    }
  }

  const load = async () => {
    try {
      const path = await chooseFile({ filters })
      if (!path) return
      setLoaded(readSettings(await api.readSettings(path)))
      setOpen(true)
    } catch (error) {
      fail('설정을 불러오지 못했습니다.', error)
    }
  }

  const apply = () => {
    if (!loaded) return
    updateConfig({ ...loaded.settings, acknowledged: false })
    setOpen(false)
    log('info', '파일에서 설정을 불러왔습니다.')
    notify('설정을 불러왔습니다. ‘Windows 재설치’에서 확인할 수 있습니다.')
  }

  return (
    <section className="block" data-tour="settings-file">
      <h2>재설치 설정 파일</h2>
      <div className="panel setting-row">
        <span className="switch-text">
          <span className="switch-label">고른 앱, 계정, 세부 설정을 파일로 보관</span>
          <span className="hint">비밀번호, 제품 키, 디스크 선택은 저장하지 않습니다.</span>
        </span>
        <span className="row-actions">
          <Button size="sm" disabled={phase !== 'configure'} onClick={() => void load()}>
            불러오기
          </Button>
          <Button size="sm" disabled={phase !== 'configure'} onClick={() => void save()}>
            저장
          </Button>
        </span>
      </div>
      <Dialog
        open={open}
        title="이 설정을 불러올까요?"
        confirmLabel="불러오기"
        cancelLabel="취소"
        onClose={() => setOpen(false)}
        onConfirm={apply}
      >
        {loaded && (
          <>
            <p>
              앱 {loaded.settings.appIds.length}개와 켜진 세부 설정{' '}
              {Object.values(loaded.settings.prefs).filter(Boolean).length}개가 들어 있습니다. 지금 고른 내용은 이 파일의 내용으로 바뀝니다.
            </p>
            {loaded.missingApps > 0 && <p>지금 목록에 없는 앱 {loaded.missingApps}개는 빼고 불러옵니다.</p>}
            <p className="hint">비밀번호와 제품 키는 필요하면 다시 입력해 주세요.</p>
          </>
        )}
      </Dialog>
    </section>
  )
}
