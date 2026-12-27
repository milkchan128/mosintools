import { useCallback, useEffect, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { Eye, EyeOff, Lock, RotateCw, Wifi, WifiHigh, WifiLow, WifiOff } from 'lucide-react'
import { t, tx } from '../i18n'
import { api, errorText } from '../services/api'
import type { WifiList, WifiNetwork } from '../services/api'
import { useSetup } from '../state/SetupContext'
import { Button, TextField, vars } from './controls'

/** 목록에 없는 Wi-Fi를 직접 입력하는 줄 */
const MANUAL = 'manual'
const REFRESH = 15_000

const open = (network: WifiNetwork) => network.security === 'open' || network.security === 'owe'
const needsPassword = (network: WifiNetwork) => !open(network) && network.security !== 'enterprise'
const signalText = (signal: number) => (signal > 66 ? t('신호 강함') : signal > 33 ? t('신호 보통') : t('신호 약함'))

function Signal({ value }: { value: number }) {
  const Icon = value > 66 ? Wifi : value > 33 ? WifiHigh : WifiLow
  return <Icon aria-hidden="true" />
}

/** 인터넷이 없을 때 Wi-Fi를 골라 연결하는 화면. 연결되면 기다리던 작업이 알아서 이어진다. */
export function NetworkPanel() {
  const { log, setCovered } = useSetup()
  const [list, setList] = useState<WifiList>()
  const [scanning, setScanning] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState<string>()
  const [error, setError] = useState<string>()
  const alive = useRef(true)
  const searching = useRef(false)

  const scan = useCallback(async () => {
    if (searching.current) return
    searching.current = true
    setScanning(true)
    const next = await api.wifiList().catch(() => undefined)
    searching.current = false
    if (!alive.current) return
    if (next) setList(next)
    setScanning(false)
  }, [])

  useEffect(() => {
    alive.current = true
    void scan()
    return () => {
      alive.current = false
    }
  }, [scan])

  // 비밀번호를 쓰는 동안 목록이 움직이지 않게 고르기 전에만 다시 찾는다.
  useEffect(() => {
    if (chosen || busy) return
    const timer = setInterval(() => void scan(), REFRESH)
    return () => clearInterval(timer)
  }, [chosen, busy, scan])

  const choose = (id: string) => {
    setChosen(chosen === id ? undefined : id)
    setPassword('')
    setVisible(false)
    setError(undefined)
  }

  const connect = async (network?: WifiNetwork) => {
    const title = network?.name ?? name.trim()
    setBusy(true)
    setError(undefined)
    setJoined(undefined)
    try {
      await api.wifiConnect({ id: network?.id ?? null, name: title, security: network?.security ?? null, password })
      log('info', t('Wi-Fi에 연결했습니다.'))
      if (!alive.current) return
      setJoined(title)
      setChosen(undefined)
      void scan()
    } catch (cause) {
      log('warn', t('Wi-Fi에 연결하지 못했습니다. {reason}', { reason: errorText(cause) }))
      if (alive.current) setError(errorText(cause))
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const submit = (event: SyntheticEvent, network?: WifiNetwork) => {
    event.preventDefault()
    void connect(network)
  }

  const allow = async () => {
    await api.wifiAllowLocation().catch((cause: unknown) => setError(errorText(cause)))
    void scan()
  }

  const openSettings = async () => {
    setCovered(false)
    await api.openNetworkSettings().catch((cause: unknown) => log('warn', errorText(cause)))
  }

  const form = (network?: WifiNetwork) =>
    network?.security === 'enterprise' ? (
      <p className="hint wifi-form reveal">
        {t('회사나 학교 계정이 필요한 Wi-Fi입니다. Windows 네트워크 설정에서 연결해 주세요.')}
      </p>
    ) : (
      <form className="wifi-form reveal" onSubmit={(e) => submit(e, network)}>
        {!network && (
          <TextField label={t('Wi-Fi 이름')} name="ssid" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        )}
        {(!network || needsPassword(network)) && (
          <div className="wifi-password">
            <TextField
              label={network ? t('비밀번호') : t('비밀번호 (없으면 비워 두기)')}
              name="wifi-password"
              type={visible ? 'text' : 'password'}
              value={password}
              autoFocus={!!network}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button
              variant="quiet"
              aria-label={t('비밀번호 보기')}
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </div>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <Button
          type="submit"
          variant="primary"
          disabled={busy || (network ? needsPassword(network) && !password : !name.trim())}
        >
          {busy && <RotateCw aria-hidden="true" className="icon-spin" />}
          {busy ? t('연결하는 중…') : t('연결')}
        </Button>
      </form>
    )

  return (
    <section className="network reveal" aria-labelledby="network-title">
      <div>
        <h2 id="network-title">{t('인터넷에 연결해 주세요')}</h2>
        <p className="hint">{t('드라이버와 앱을 받을 때 필요합니다. 연결되면 바로 이어집니다.')}</p>
      </div>

      {joined && (
        <p className="network-state" role="status">
          <Wifi aria-hidden="true" />
          <span>
            {tx('{joined}에 연결했습니다. 인터넷이 되는지 확인하고 있습니다.', { joined: <strong translate="no">{joined}</strong> })}
          </span>
        </p>
      )}

      {!list ? (
        <p className="network-state" role="status">
          <span className="wifi-pulse" aria-hidden="true">
            <Wifi />
          </span>
          {t('주변 Wi-Fi를 찾고 있습니다')}
        </p>
      ) : !list.adapter ? (
        <p className="network-state">
          <WifiOff aria-hidden="true" />
          <span>{t('Wi-Fi 장치를 찾지 못했습니다. 랜선이나 휴대폰 USB 테더링을 연결해 주세요.')}</span>
        </p>
      ) : list.radioOff ? (
        <p className="network-state">
          <WifiOff aria-hidden="true" />
          <span>{t('무선이 꺼져 있습니다. 노트북의 무선 스위치나 비행기 모드 키를 확인해 주세요.')}</span>
        </p>
      ) : (
        <>
          {list.denied && !list.networks.length && (
            <div className="network-denied">
              <p>
                {t('Windows는 위치 권한이 있어야 Wi-Fi 목록을 보여 줍니다. 연결할 때까지만 허용하고 끝나면 원래대로 되돌립니다.')}
              </p>
              <Button size="sm" onClick={() => void allow()}>
                {t('허용하고 목록 보기')}
              </Button>
            </div>
          )}
          <ul className="wifi-list">
            {list.networks.map((network, i) => (
              <li key={network.id} style={vars({ '--i': Math.min(i, 8) })}>
                <button
                  type="button"
                  className="wifi-row"
                  aria-expanded={chosen === network.id}
                  disabled={busy}
                  onClick={() => choose(network.id)}
                >
                  <Signal value={network.signal} />
                  <span className="wifi-name" translate="no">
                    {network.name}
                  </span>
                  <span className="sr-only">{signalText(network.signal)}</span>
                  {network.connected && <span className="hint">{t('연결됨')}</span>}
                  {!open(network) && <Lock aria-label={t('비밀번호 필요')} className="wifi-lock" />}
                </button>
                {chosen === network.id && form(network)}
              </li>
            ))}
            <li>
              <button
                type="button"
                className="wifi-row"
                aria-expanded={chosen === MANUAL}
                disabled={busy}
                onClick={() => choose(MANUAL)}
              >
                <Wifi aria-hidden="true" />
                <span className="wifi-name">{t('이름을 직접 입력하기')}</span>
              </button>
              {chosen === MANUAL && form()}
            </li>
          </ul>
        </>
      )}

      <div className="network-actions">
        <Button size="sm" disabled={scanning || busy} onClick={() => void scan()}>
          <RotateCw aria-hidden="true" className={scanning ? 'icon-spin' : 'icon-spin-hover'} />
          {scanning ? t('찾는 중…') : t('다시 찾기')}
        </Button>
        <Button size="sm" variant="quiet" onClick={() => void openSettings()}>
          {t('Windows 네트워크 설정')}
        </Button>
        <Button size="sm" variant="quiet" disabled={busy} onClick={() => void api.skipNetwork()}>
          {t('인터넷 없이 계속')}
        </Button>
      </div>
    </section>
  )
}
