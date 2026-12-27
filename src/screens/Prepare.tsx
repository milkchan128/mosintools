import { useState } from 'react'
import { Power, RotateCw } from 'lucide-react'
import { t } from '../i18n'
import { Button, Dialog, vars } from '../components/controls'
import { Count, QueueStrip, StatusGlyph, TaskRow } from '../components/progress'
import { laterSteps, windowsName } from '../core/buildTasks'
import { summarize } from '../core/taskQueue'
import { api, errorText } from '../services/api'
import { useSetup, useTasks } from '../state/SetupContext'
import { useUi } from '../state/UiContext'

export function Prepare() {
  const { config, queues, cleaning, cleanUp, log } = useSetup()
  const { notify, navigate } = useUi()
  const tasks = useTasks(queues.prepare)
  const [dialog, setDialog] = useState<'cancel' | 'reboot' | null>(null)
  const [rebooting, setRebooting] = useState(false)
  const { progress, current, failed, done, total } = summarize(tasks)
  const ready = total > 0 && done === total

  const title = ready
    ? t('재부팅할 준비가 됐습니다')
    : failed
      ? t('준비가 멈췄습니다')
      : t('재설치를 준비하고 있습니다')
  const lead = ready
    ? t('열어 둔 파일을 저장한 뒤 재부팅해 주세요. 재부팅하면 디스크를 지우기 시작합니다.')
    : failed
      ? t('아래에서 이유를 확인하고 다시 시도해 주세요. 아직 지워진 자료는 없습니다.')
      : t('{windows} 설치 파일과 드라이버를 준비합니다. 재부팅 전까지는 PC를 계속 쓸 수 있습니다.', { windows: windowsName(config) })

  const cancel = async () => {
    setDialog(null)
    log('warn', t('사용자가 재설치 준비를 취소했습니다.'))
    const error = await cleanUp()
    notify(error ?? t('재설치를 취소했습니다. 선택한 내용은 그대로 남아 있습니다.'))
    navigate('reinstall')
  }

  const reboot = async () => {
    setDialog(null)
    setRebooting(true)
    log('info', t('설치 환경으로 재부팅합니다.'))
    try {
      await api.rebootToInstall()
    } catch (error) {
      setRebooting(false)
      log('error', errorText(error))
      notify(errorText(error))
    }
  }

  if (cleaning) {
    return (
      <div className="page stage">
        <header className="page-head">
          <h1>{t('원래대로 되돌리고 있습니다')}</h1>
          <p role="status">{t('준비한 파일을 지우고 C:를 원래 크기로 넓힙니다. 잠시만 기다려 주세요.')}</p>
        </header>
      </div>
    )
  }

  return (
    <div className="page stage">
      <header className="stage-head">
        <div className="page-head">
          <h1 className="swap-in" key={title}>
            {title}
          </h1>
          <p aria-live="polite">{lead}</p>
        </div>
        <p className="stage-figure" aria-hidden="true">
          <Count value={progress * 100} />
          <span>%</span>
        </p>
      </header>
      <QueueStrip tasks={tasks} label={t('재설치 준비 진행률')} />
      <p className="sr-only" role="status">
        {current ? t('{title} 진행 중', { title: t(current.title) }) : ''}
      </p>

      <section className="block">
        <h2>{t('지금 Windows에서 하는 일')}</h2>
        <ol className="task-list">
          {tasks.map((task, i) => (
            <TaskRow key={task.id} task={task} index={i} onRetry={(id) => void queues.prepare.retry([id])} />
          ))}
        </ol>
      </section>

      <div className="reboot-line" data-ready={ready || undefined}>
        <span className="reboot-icon">
          <Power aria-hidden="true" />
        </span>
        <span>{ready ? t('이제 재부팅할 수 있습니다') : t('준비가 끝나면 재부팅')}</span>
      </div>

      <section className="block">
        <h2>{t('재부팅 후 WinPE에서 하는 일')}</h2>
        <p className="block-lead">
          {t('WinPE는 Windows를 설치할 때만 잠깐 실행되는 작은 환경입니다. 이때는 PC를 쓸 수 없습니다.')}
        </p>
        <ol className="later-list">
          {laterSteps.map((step, i) => (
            <li key={step.id} style={vars({ '--i': i })}>
              <StatusGlyph status="waiting" />
              <span className="task-title">{t(step.title)}</span>
              <span className="hint">{t(step.detail)}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="stage-actions">
        <Button variant="quiet" disabled={rebooting} onClick={() => setDialog('cancel')}>
          {t('재설치 취소')}
        </Button>
        <Button variant="primary" disabled={!ready || rebooting} onClick={() => setDialog('reboot')}>
          <RotateCw aria-hidden="true" className="icon-spin-hover" />
          {rebooting ? t('재부팅하는 중…') : t('지금 재부팅')}
        </Button>
      </div>

      <Dialog
        open={dialog === 'cancel'}
        title={t('재설치를 취소할까요?')}
        confirmLabel={t('재설치 취소')}
        cancelLabel={t('계속 준비')}
        onClose={() => setDialog(null)}
        onConfirm={() => void cancel()}
      >
        <p>{t('복사한 설치 파일을 지우고 C:를 원래 크기로 되돌립니다. 원본 ISO와 디스크의 자료는 바뀌지 않습니다.')}</p>
      </Dialog>
      <Dialog
        open={dialog === 'reboot'}
        title={t('지금 재부팅할까요?')}
        tone="danger"
        confirmLabel={t('재부팅하고 설치')}
        cancelLabel={t('나중에')}
        onClose={() => setDialog(null)}
        onConfirm={() => void reboot()}
      >
        <p>{t('재부팅하면 선택한 영역을 지우고 Windows를 설치합니다. 이 단계부터는 취소할 수 없습니다.')}</p>
        <p>
          <strong>{t('저장하지 않은 작업은 사라집니다.')}</strong>{' '}
          {t('노트북은 충전기를 연결해 두고, 끝날 때까지 전원을 끄지 마세요.')}
        </p>
      </Dialog>
    </div>
  )
}
