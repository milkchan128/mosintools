import { getCurrentWindow } from '@tauri-apps/api/window'
import { ChevronDown, Globe } from 'lucide-react'
import { languages, setLang, t, useLang } from '../i18n'
import type { Lang } from '../i18n'
import { Mark } from './Mark'

const captions = [
  { label: '최소화', path: 'M0 5h10', run: () => getCurrentWindow().minimize() },
  { label: '최대화', path: 'M.5.5h9v9h-9z', run: () => getCurrentWindow().toggleMaximize() },
  { label: '닫기', path: 'M0 0l10 10M10 0L0 10', run: () => getCurrentWindow().close() },
]

/** 어떤 언어로 보고 있어도 찾을 수 있게 언어 이름은 번역하지 않는다. */
function LanguageMenu() {
  const lang = useLang()
  return (
    <span className="language">
      <Globe aria-hidden="true" />
      <select name="language" aria-label={t('언어')} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
        {languages.map(({ value, label, tag }) => (
          <option key={value} value={value} lang={tag}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </span>
  )
}

export function TitleBar() {
  return (
    <header className="titlebar" data-tauri-drag-region="deep">
      <span className="titlebar-name" translate="no">
        <Mark />
        MosinTools
      </span>
      <LanguageMenu />
      <div className="captions">
        {captions.map(({ label, path, run }) => (
          <button key={label} type="button" className="caption" aria-label={t(label)} onClick={() => void run()}>
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ))}
      </div>
    </header>
  )
}
