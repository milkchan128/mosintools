import { getCurrentWindow } from '@tauri-apps/api/window'
import { Mark } from './Mark'

const captions = [
  { label: '최소화', path: 'M0 5h10', run: () => getCurrentWindow().minimize() },
  { label: '최대화', path: 'M.5.5h9v9h-9z', run: () => getCurrentWindow().toggleMaximize() },
  { label: '닫기', path: 'M0 0l10 10M10 0L0 10', run: () => getCurrentWindow().close() },
]

export function TitleBar() {
  return (
    <header className="titlebar" data-tauri-drag-region="deep">
      <span className="titlebar-name" translate="no">
        <Mark />
        MosinTools
      </span>
      <div className="captions">
        {captions.map(({ label, path, run }) => (
          <button key={label} type="button" className="caption" aria-label={label} onClick={() => void run()}>
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ))}
      </div>
    </header>
  )
}
