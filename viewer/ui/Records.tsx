import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button, SearchField, Segmented } from '../../src/components/controls'
import { api, PAGE } from './api'
import type { Entry, Filter } from './api'
import { describe, formatAgo, formatAt, formatNumber, kindName, parseData, shortId } from './labels'
import { Failed, useLoad } from './load'

/** 로그, 오류, 사용 기록을 시간 순서로 보여 준다. install을 주면 그 PC의 기록만 나온다. */
export function LogsScreen({ revision, install, openInstall }: { revision: number; install: string; openInstall: (id: string) => void }) {
  const [kind, setKind] = useState<NonNullable<Filter['kind']>>('')
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [older, setOlder] = useState<Entry[]>([])
  const [ended, setEnded] = useState(false)
  const [failed, setFailed] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), 250)
    return () => clearTimeout(timer)
  }, [typed])

  const filter = { kind, query, install }
  const { data, error, busy } = useLoad(() => api.entries(filter), [kind, query, install, revision])
  useEffect(() => {
    setOlder([])
    setEnded(false)
  }, [data])

  const entries = [...(data ?? []), ...older]
  const more = !ended && entries.length > 0 && entries.length % PAGE === 0
  const loadMore = async () => {
    const last = entries.at(-1)!
    try {
      const next = await api.entries({ ...filter, before: [last.at, last.id] })
      setOlder((list) => [...list, ...next])
      setEnded(next.length < PAGE)
    } catch (reason) {
      setFailed(String(reason))
    }
  }

  return (
    <div className="page viewer-page">
      <header className="page-head viewer-head">
        <h1>로그</h1>
      </header>
      <div className="toolbar">
        <Segmented
          label="기록 종류"
          value={kind}
          options={[
            { value: '', label: '전체' },
            { value: 'log', label: '로그' },
            { value: 'error', label: '오류' },
            { value: 'usage', label: '사용' },
          ]}
          onChange={setKind}
        />
        <SearchField label="내용, 오류 코드 검색" value={typed} onChange={setTyped} />
        {install && (
          <Button size="sm" onClick={() => openInstall('')}>
            PC {shortId(install)}만 보는 중
            <X aria-label="모든 PC 보기" />
          </Button>
        )}
      </div>
      {(error || failed) && <Failed reason={error || failed} />}
      {data && !entries.length && <p className="empty">{query || kind || install ? '조건에 맞는 기록이 없습니다.' : '아직 받은 기록이 없습니다.'}</p>}
      <ol className="records" data-busy={busy || undefined}>
        {entries.map((entry) => (
          <li key={entry.id} data-kind={entry.kind} data-level={entry.level ?? undefined}>
            <time className="num">{formatAt(entry.at)}</time>
            <span className="record-kind">{entry.level === 'warn' ? '주의' : kindName[entry.kind]}</span>
            <span className="record-text">{describe(entry)}</span>
            <span className="hint num">{entry.version}</span>
            <button type="button" className="about-link num" title="이 PC의 기록만 보기" onClick={() => openInstall(entry.install)}>
              {shortId(entry.install)}
            </button>
          </li>
        ))}
      </ol>
      {more && (
        <Button className="records-more" onClick={() => void loadMore()}>
          이전 기록 더 보기
        </Button>
      )}
    </div>
  )
}

export function InstallsScreen({ revision, openInstall }: { revision: number; openInstall: (id: string) => void }) {
  const { data, error } = useLoad(api.installs, [revision])
  return (
    <div className="page viewer-page">
      <header className="page-head viewer-head">
        <h1>사용자 PC</h1>
      </header>
      <p className="block-lead viewer-lead">PC는 무작위 번호로만 구분합니다. 누르면 그 PC의 기록을 볼 수 있습니다.</p>
      {error && <Failed reason={error} />}
      {data && !data.length && <p className="empty">아직 기록을 보낸 PC가 없습니다.</p>}
      {!!data?.length && (
        <table className="table table-rows">
          <thead>
            <tr>
              <th>번호</th>
              <th>Windows</th>
              <th>사양</th>
              <th>앱 버전</th>
              <th className="table-number">실행</th>
              <th className="table-number">오류</th>
              <th>마지막 기록</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item) => {
              const pc = parseData(item.pc)
              return (
                <tr key={item.id}>
                  <td>
                    <button type="button" className="about-link num" onClick={() => openInstall(item.id)}>
                      {shortId(item.id)}
                    </button>
                  </td>
                  <td>{String(pc.windows ?? '알 수 없음')}</td>
                  <td>{[pc.processor, pc.memory, pc.graphics].filter(Boolean).join(' · ')}</td>
                  <td>{item.version}</td>
                  <td className="table-number">{formatNumber(item.launches)}</td>
                  <td className="table-number" data-bad={item.errors > 0 || undefined}>
                    {formatNumber(item.errors)}
                  </td>
                  <td title={formatAt(item.last)}>{formatAgo(item.last)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
