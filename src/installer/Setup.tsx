import { useEffect, useState } from 'react'
import { Channel, invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open } from '@tauri-apps/plugin-dialog'
import { Check, CircleAlert, Folder } from 'lucide-react'
import { t, tm, useLang } from '../i18n'
import { ConsentDetails, ConsentSwitch } from '../components/ConsentFields'
import { Button } from '../components/controls'
import { TitleBar } from '../components/TitleBar'
import { Scene } from './Scene'

interface Info {
  version: string
  installed: string | null
  folder: string
  share: boolean | null
}

type Stage = 'unpack' | 'install' | 'verify'
type Step = 'ready' | Stage | 'done' | 'failed'

const stages: { id: Stage; label: string }[] = [
  { id: 'unpack', label: '설치 파일 꺼내기' },
  { id: 'install', label: '앱 설치' },
  { id: 'verify', label: '설치 확인' },
]
/** 순식간에 끝나는 단계도 무엇을 했는지 볼 수 있게 두는 시간(ms) */
const MIN_STAGE = 700

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function Setup() {
  useLang()
  const [info, setInfo] = useState<Info>()
  const [folder, setFolder] = useState('')
  const [share, setShare] = useState(true)
  const [step, setStep] = useState<Step>('ready')
  const [error, setError] = useState('')

  useEffect(() => {
    void invoke<Info>('setup_info')
      .then((found) => {
        setInfo(found)
        setFolder(found.folder)
        setShare(found.share ?? true)
      })
      .catch((reason: unknown) => {
        setError(String(reason))
        setStep('failed')
      })
  }, [])

  const pickFolder = async () => {
    const picked = await open({ directory: true, defaultPath: folder })
    if (picked) setFolder(/[\\/]MosinTools$/i.test(picked) ? picked : `${picked.replace(/[\\/]+$/, '')}\\MosinTools`)
  }

  const install = async () => {
    // 단계가 겹쳐 지나가지 않게 차례로 보여 준다.
    let shown = Promise.resolve()
    const show = (stage: Stage) => {
      shown = shown.then(async () => {
        setStep(stage)
        await wait(MIN_STAGE)
      })
    }
    const onStage = new Channel<Stage>()
    onStage.onmessage = show
    setStep('unpack')
    try {
      await invoke('setup_install', { folder, share, onStage })
      await shown
      setStep('done')
    } catch (reason) {
      await shown
      setError(tm(String(reason)))
      setStep('failed')
    }
  }

  const launch = () =>
    invoke('setup_launch').catch((reason: unknown) => {
      setError(tm(String(reason)))
      setStep('failed')
    })

  const at = stages.findIndex((s) => s.id === step)
  const view = at >= 0 ? 'busy' : step
  const version = info?.version ?? ''

  return (
    <div className="app boot-cover setup" data-view={view}>
      <TitleBar fixed />
      <main className="setup-body">
        <Scene done={step === 'done' ? stages.length + 1 : Math.max(0, at)} view={view} />
        <section className="setup-panel" key={view} aria-live="polite">
          {view === 'ready' && (
            <>
              <h1>{info?.installed ? t('MosinTools를 새로 설치합니다') : t('MosinTools를 설치합니다')}</h1>
              <p className="setup-lead num">
                {info?.installed && info.installed !== version
                  ? t('버전 {from}을 {to}으로 바꿉니다. 설정은 그대로 남습니다.', { from: info.installed, to: version })
                  : t('버전 {version}', { version })}
              </p>
              <div className="setup-folder">
                <Folder aria-hidden="true" />
                <span title={folder} translate="no">
                  {folder}
                </span>
                {info && !info.installed && (
                  <Button size="sm" variant="quiet" onClick={() => void pickFolder()}>
                    {t('위치 바꾸기')}
                  </Button>
                )}
              </div>
              <div className="setup-consent consent">
                <ConsentSwitch share={share} onChange={setShare} />
                <ConsentDetails />
              </div>
              <div className="setup-actions">
                <Button variant="primary" disabled={!info} onClick={() => void install()}>
                  {t('설치')}
                </Button>
              </div>
            </>
          )}
          {view === 'busy' && (
            <>
              <h1>{t('설치하고 있습니다')}</h1>
              <ol className="setup-stages">
                {stages.map((stage, i) => (
                  <li key={stage.id} data-state={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
                    <span className="setup-dot">{i < at && <Check aria-hidden="true" />}</span>
                    {t(stage.label)}
                  </li>
                ))}
              </ol>
            </>
          )}
          {view === 'done' && (
            <>
              <h1>{t('설치를 마쳤습니다')}</h1>
              <p className="setup-lead">{t('바탕 화면의 MosinTools 아이콘으로도 열 수 있습니다.')}</p>
              <div className="setup-actions">
                <Button variant="primary" autoFocus onClick={() => void launch()}>
                  {t('MosinTools 열기')}
                </Button>
                <Button variant="quiet" onClick={() => void getCurrentWindow().close()}>
                  {t('닫기')}
                </Button>
              </div>
            </>
          )}
          {view === 'failed' && (
            <>
              <h1>{t('설치하지 못했습니다')}</h1>
              <p className="setup-lead setup-error" role="alert">
                <CircleAlert aria-hidden="true" />
                {error}
              </p>
              <div className="setup-actions">
                <Button variant="primary" onClick={() => setStep('ready')}>
                  {t('다시 시도')}
                </Button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
