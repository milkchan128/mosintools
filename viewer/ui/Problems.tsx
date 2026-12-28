import { useState } from 'react'
import { Check, Copy, RotateCcw } from 'lucide-react'
import { Button, Segmented } from '../../src/components/controls'
import { api } from './api'
import type { Problem } from './api'
import { formatAgo, formatAt, formatNumber, kindName, shortId, taskName } from './labels'
import { Failed, useLoad } from './load'

type Shown = 'open' | 'resolved'

function Detail({ problem, onChanged, openInstall }: { problem: Problem; onChanged: () => void; openInstall: (id: string) => void }) {
  const { data, error } = useLoad(() => api.entries({ problem: problem.key }), [problem.key, problem.count])
  const [copied, setCopied] = useState(false)
  const latest = data?.[0]

  const copy = async () => {
    const lines = [
      `${kindName[problem.kind]} ${problem.code ?? ''}`.trim(),
      problem.name && `위치: ${taskName(problem.name)}`,
      `발생: ${problem.count}건, PC ${problem.installs}대, 버전 ${problem.versions}`,
      `마지막: ${formatAt(problem.last)}`,
      latest?.message ?? problem.message,
    ]
    await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <section className="detail" key={problem.key} aria-label="오류 내용">
      <h2>{problem.code ?? kindName[problem.kind]}</h2>
      {problem.name && <p className="hint">{taskName(problem.name)}</p>}
      <pre className="detail-message">{latest?.message ?? problem.message ?? '내용이 없습니다.'}</pre>
      <dl className="detail-facts num">
        <div>
          <dt>발생</dt>
          <dd>{formatNumber(problem.count)}건</dd>
        </div>
        <div>
          <dt>PC</dt>
          <dd>{formatNumber(problem.installs)}대</dd>
        </div>
        <div>
          <dt>버전</dt>
          <dd>{problem.versions.split(',').join(', ')}</dd>
        </div>
        <div>
          <dt>처음</dt>
          <dd>{formatAt(problem.first)}</dd>
        </div>
        <div>
          <dt>마지막</dt>
          <dd>{formatAt(problem.last)}</dd>
        </div>
      </dl>
      <div className="row-actions">
        <Button size="sm" variant="primary" onClick={() => void api.resolve(problem.key, !problem.resolved).then(onChanged)}>
          {problem.resolved ? <RotateCcw aria-hidden="true" /> : <Check aria-hidden="true" />}
          {problem.resolved ? '다시 열기' : '해결함으로 표시'}
        </Button>
        <Button size="sm" onClick={() => void copy()}>
          <Copy aria-hidden="true" />
          {copied ? '복사했습니다' : '내용 복사'}
        </Button>
      </div>
      <h3>최근 발생</h3>
      {error && <Failed reason={error} />}
      <ul className="occurrences num">
        {data?.slice(0, 30).map((entry) => (
          <li key={entry.id}>
            <time>{formatAt(entry.at)}</time>
            <span>{entry.version}</span>
            <button type="button" className="about-link" title="이 PC의 기록 보기" onClick={() => openInstall(entry.install)}>
              PC {shortId(entry.install)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ProblemsScreen({ revision, onChanged, openInstall }: { revision: number; onChanged: () => void; openInstall: (id: string) => void }) {
  const [shown, setShown] = useState<Shown>('open')
  const [picked, setPicked] = useState<string>()
  const { data, error } = useLoad(api.problems, [revision])
  const list = data?.filter((p) => p.resolved === (shown === 'resolved')) ?? []
  const current = list.find((p) => p.key === picked) ?? list[0]
  return (
    <div className="page viewer-page viewer-fill">
      <header className="page-head viewer-head">
        <h1>오류</h1>
        <Segmented
          label="해결 여부"
          value={shown}
          options={[
            { value: 'open', label: '확인할 오류' },
            { value: 'resolved', label: '해결함' },
          ]}
          onChange={setShown}
        />
      </header>
      {error && <Failed reason={error} />}
      {data && !current && <p className="empty">{shown === 'open' ? '확인할 오류가 없습니다.' : '해결했다고 표시한 오류가 없습니다.'}</p>}
      {current && (
        <div className="split">
          <ul className="problems">
            {list.map((p) => (
              <li key={p.key}>
                <button type="button" aria-current={p.key === current.key || undefined} onClick={() => setPicked(p.key)}>
                  <span className="problem-title">
                    <strong>{p.code ?? kindName[p.kind]}</strong>
                    {p.returned && <span className="tag">다시 생김</span>}
                    <span className="hint num">{formatAgo(p.last)}</span>
                  </span>
                  <span className="problem-text">{p.message?.split('\n')[0] ?? p.name}</span>
                  <span className="hint num">
                    {formatNumber(p.count)}건 · PC {formatNumber(p.installs)}대
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Detail problem={current} onChanged={onChanged} openInstall={openInstall} />
        </div>
      )}
    </div>
  )
}
