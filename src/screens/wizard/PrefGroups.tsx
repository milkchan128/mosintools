import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Dialog, SwitchRow } from '../../components/controls'
import { isAvailable } from '../../core/unattend'
import { builtInApps, prefGroups } from '../../data/prefs'
import { useSetup } from '../../state/SetupContext'
import type { PrefKey } from '../../types'
import { DesktopPreview } from './DesktopPreview'

const APPS = '설치하지 않을 기본 앱'

/** 세부 설정 묶음 목록. 묶음을 누르면 팝업에서 설정한다. */
export function PrefGroups() {
  const { config, updateConfig } = useSetup()
  const [open, setOpen] = useState(false)
  // 닫히는 동안에도 내용이 남아 있도록 마지막에 연 묶음을 기억한다.
  const [title, setTitle] = useState(prefGroups[0].title)
  const [focusKey, setFocusKey] = useState<PrefKey>()

  const groups = prefGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => isAvailable(item, config)),
  }))
  const group = groups.find((g) => g.title === title)
  const rows = [
    ...groups.map(({ title, items }) => ({
      title,
      status: `${items.length}개 중 ${items.filter((item) => config.prefs[item.key]).length}개 켬`,
    })),
    { title: APPS, status: `${config.removeApps.length}개 선택` },
  ]

  const show = (next: string) => {
    setTitle(next)
    setFocusKey(undefined)
    setOpen(true)
  }

  const toggleApp = (id: string) =>
    updateConfig({
      removeApps: config.removeApps.includes(id)
        ? config.removeApps.filter((a) => a !== id)
        : [...config.removeApps, id],
    })

  return (
    <>
      <div className="pref-groups">
        {rows.map((row) => (
          <button
            key={row.title}
            type="button"
            className="pref-group"
            aria-haspopup="dialog"
            onClick={() => show(row.title)}
          >
            <span className="pref-title">{row.title}</span>
            <span className="hint num">{row.status}</span>
            <ChevronRight aria-hidden="true" />
          </button>
        ))}
      </div>

      <Dialog
        open={open}
        title={title}
        size={group?.visible ? 'xl' : 'lg'}
        confirmLabel="완료"
        onConfirm={() => setOpen(false)}
        onClose={() => setOpen(false)}
      >
        {group ? (
          <div className={group.visible ? 'pref-dialog' : undefined}>
            <div className="row-list">
              {group.items.map((item) => (
                <div
                  key={item.key}
                  onPointerEnter={() => setFocusKey(item.key)}
                  onFocus={() => setFocusKey(item.key)}
                >
                  <SwitchRow
                    label={item.label}
                    description={item.description}
                    checked={config.prefs[item.key]}
                    onChange={(value) => updateConfig({ prefs: { ...config.prefs, [item.key]: value } })}
                  />
                </div>
              ))}
            </div>
            {group.visible && <DesktopPreview config={config} focusKey={focusKey} />}
          </div>
        ) : (
          <>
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
          </>
        )}
      </Dialog>
    </>
  )
}
