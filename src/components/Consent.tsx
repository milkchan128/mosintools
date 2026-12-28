import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { api, errorText } from '../services/api'
import { trackStart } from '../services/telemetry'
import { getDevice } from '../state/device'
import { useUi } from '../state/UiContext'
import { ConsentDetails, ConsentSwitch } from './ConsentFields'
import { Dialog } from './controls'

/** 아직 답하지 않은 사용자에게 한 번 묻는다. 답하기 전에는 아무것도 보내지 않는다. */
export function ConsentDialog() {
  const { notify } = useUi()
  const [open, setOpen] = useState(false)
  const [share, setShare] = useState(true)

  useEffect(() => {
    let stopped = false
    void api
      .getConsent()
      .then((saved) => {
        if (!stopped) setOpen(saved === null)
      })
      .catch(() => {})
    return () => {
      stopped = true
    }
  }, [])

  const save = async () => {
    try {
      await api.setConsent(share)
      setOpen(false)
      if (share) trackStart(getDevice().pc)
    } catch (error) {
      notify(errorText(error))
    }
  }

  return (
    <Dialog
      open={open}
      title={t('오류와 사용 기록을 보내 주시겠어요?')}
      confirmLabel={t('선택 저장')}
      cancelLabel={t('나중에')}
      onConfirm={() => void save()}
      onClose={() => setOpen(false)}
    >
      <p>{t('오류가 난 곳과 자주 쓰는 기능을 알면 더 빨리 고칠 수 있습니다. 답하기 전에는 아무것도 보내지 않습니다.')}</p>
      <div className="consent">
        <ConsentSwitch share={share} onChange={setShare} />
        <ConsentDetails />
      </div>
    </Dialog>
  )
}
