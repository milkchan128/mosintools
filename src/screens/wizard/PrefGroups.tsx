import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { t } from '../../i18n'
import { Dialog, SwitchRow } from '../../components/controls'
import { isAvailable, isModifiedIso, isWindows11 } from '../../core/unattend'
import { builtInApps, prefGroups, prefItems } from '../../data/prefs'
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
  const limited = prefItems.filter((item) => item.originalOnly && (!item.win11 || isWindows11(config))).length
  const group = groups.find((g) => g.title === title)
  const rows = [
    ...groups.map(({ title, items }) => ({
      title,
      status: t('{total}개 중 {n}개 켬', { total: items.length, n: items.filter((item) => config.prefs[item.key]).length }),
    })),
    ...(isModifiedIso(config) ? [] : [{ title: APPS, status: t('{n}개 선택', { n: config.removeApps.length }) }]),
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
      {isModifiedIso(config) && (
        <p className="hint">{t('수정된 ISO에서 문제가 생길 수 있는 설정 {n}개와 기본 앱 제외는 뺐습니다.', { n: limited })}</p>
      )}
      <div className="pref-groups">
        {rows.map((row) => (
          <button
            key={row.title}
            type="button"
            className="pref-group"
            aria-haspopup="dialog"
            onClick={() => show(row.title)}
          >
            <span className="pref-title">{t(row.title)}</span>
            <span className="hint num">{row.status}</span>
            <ChevronRight aria-hidden="true" />
          </button>
        ))}
      </div>

      <Dialog
        open={open}
        title={t(title)}
        size={group?.visible ? 'xl' : 'lg'}
        confirmLabel={t('완료')}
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
                    label={t(item.label)}
                    description={t(item.description)}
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
            <p className="hint">{t('고른 앱은 새 Windows에서 빠집니다. 필요하면 Microsoft Store에서 다시 받을 수 있습니다.')}</p>
            <div className="chips">
              {builtInApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  className="chip"
                  aria-pressed={config.removeApps.includes(app.id)}
                  onClick={() => toggleApp(app.id)}
                >
                  {t(app.name)}
                </button>
              ))}
            </div>
          </>
        )}
      </Dialog>
    </>
  )
}
