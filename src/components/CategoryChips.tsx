import { t } from '../i18n'
import { categories } from '../data/catalog'
import type { AppCategory } from '../types'

export type CategoryFilter = AppCategory | 'all'

interface Props {
  value: CategoryFilter
  onChange: (value: CategoryFilter) => void
}

/** 앱 목록을 분류별로 나눠 보는 단추 묶음 */
export function CategoryChips({ value, onChange }: Props) {
  return (
    <div className="chips" role="group" aria-label={t('분류')}>
      {[{ id: 'all' as const, name: '전체' }, ...categories].map((c) => (
        <button
          key={c.id}
          type="button"
          className="chip"
          aria-pressed={value === c.id}
          onClick={() => onChange(c.id)}
        >
          {t(c.name)}
        </button>
      ))}
    </div>
  )
}
