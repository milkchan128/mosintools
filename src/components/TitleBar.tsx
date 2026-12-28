import { getCurrentWindow } from '@tauri-apps/api/window'
import { Check, ChevronDown } from 'lucide-react'
import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { languages, setLang, t, useLang } from '../i18n'
import type { Lang } from '../i18n'
import { Mark } from './Mark'

const captions = [
  { label: '최소화', path: 'M0 5h10', run: () => getCurrentWindow().minimize() },
  { label: '최대화', path: 'M.5.5h9v9h-9z', run: () => getCurrentWindow().toggleMaximize() },
  { label: '닫기', path: 'M0 0l10 10M10 0L0 10', run: () => getCurrentWindow().close() },
]

const flags = import.meta.glob<string>('../assets/flags/*.svg', { eager: true, import: 'default' })

const Flag = ({ lang }: { lang: Lang }) => <img className="language-flag" src={flags[`../assets/flags/${lang}.svg`]} alt="" />

/** 어떤 언어로 보고 있어도 찾을 수 있게 언어 이름은 번역하지 않는다. */
function LanguageMenu() {
  const lang = useLang()
  const menu = useRef<HTMLDivElement>(null)

  const move = (event: KeyboardEvent) => {
    const all = [...menu.current!.querySelectorAll('button')]
    const focused = all.indexOf(document.activeElement as HTMLButtonElement)
    const at = focused < 0 ? languages.findIndex((l) => l.value === lang) : focused
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    all.at(to % all.length)?.focus()
  }

  return (
    <div className="language" data-tauri-drag-region="false">
      <button type="button" className="language-button" aria-label={`${t('언어')}: ${languages.find((l) => l.value === lang)!.label}`} aria-haspopup="menu" popoverTarget="language-menu">
        <Flag lang={lang} />
        <span translate="no">{languages.find((l) => l.value === lang)!.label}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      <div
        ref={menu}
        id="language-menu"
        className="language-menu"
        popover="auto"
        role="menu"
        tabIndex={-1}
        aria-label={t('언어')}
        translate="no"
        onKeyDown={move}
        onToggle={(e) => e.newState === 'open' && menu.current?.focus()}
      >
        {languages.map(({ value, label, tag }) => (
          <button
            key={value}
            type="button"
            role="menuitemradio"
            aria-checked={value === lang}
            tabIndex={-1}
            lang={tag}
            onClick={() => {
              menu.current?.hidePopover()
              setLang(value)
            }}
          >
            <Flag lang={value} />
            {label}
            {value === lang && <Check aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  )
}

/** 창 단추. 크기를 바꿀 수 없는 창에는 최대화 단추를 두지 않는다. */
export function Captions({ fixed = false }: { fixed?: boolean }) {
  return (
    <div className="captions">
      {captions.filter((c) => !fixed || c.label !== '최대화').map(({ label, path, run }) => (
        <button key={label} type="button" className="caption" aria-label={t(label)} onClick={() => void run()}>
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d={path} />
          </svg>
        </button>
      ))}
    </div>
  )
}

export function TitleBar({ fixed }: { fixed?: boolean }) {
  return (
    <header className="titlebar" data-tauri-drag-region="deep">
      <span className="titlebar-name" translate="no">
        <Mark />
        MosinTools
      </span>
      <LanguageMenu />
      <Captions fixed={fixed} />
    </header>
  )
}
