import { useState } from 'react'
import { Segmented } from '../../src/components/controls'
import { api } from './api'
import { Bars, Card, Columns } from './charts'
import { formatLongDay, formatNumber, languageName, screenName, taskName } from './labels'
import { Failed, useLoad } from './load'

type Range = '7' | '30' | '90'

function Tile({ label, value, before, note }: { label: string; value: number; before?: number; note?: string }) {
  const change = before === undefined ? 0 : value - before
  return (
    <div className="tile">
      <dt>{label}</dt>
      <dd>{formatNumber(value)}</dd>
      <span className="hint">
        {note ?? (change === 0 ? '이전 기간과 같음' : `이전 기간보다 ${formatNumber(Math.abs(change))} ${change > 0 ? '많음' : '적음'}`)}
      </span>
    </div>
  )
}

export function OverviewScreen({ revision }: { revision: number }) {
  const [range, setRange] = useState<Range>('30')
  const { data, error, busy } = useLoad(() => api.overview(Number(range)), [range, revision])
  return (
    <div className="page viewer-page">
      <header className="page-head viewer-head">
        <h1>사용 통계</h1>
        <Segmented
          label="기간"
          value={range}
          options={[
            { value: '7', label: '7일' },
            { value: '30', label: '30일' },
            { value: '90', label: '90일' },
          ]}
          onChange={setRange}
        />
      </header>
      {error && <Failed reason={error} />}
      {data && (
        <div className="overview" data-busy={busy || undefined}>
          <dl className="tiles">
            <Tile label="사용한 PC" value={data.installs} before={data.previous.installs} />
            <Tile label="새 PC" value={data.newInstalls} note="이 기간에 처음 기록된 PC" />
            <Tile label="실행 횟수" value={data.launches} before={data.previous.launches} />
            <Tile label="오류" value={data.errors} before={data.previous.errors} />
          </dl>
          <div className="charts">
            <Columns title="날짜별 사용한 PC" unit="대" days={data.days.map((d) => ({ day: d.day, value: d.installs }))} />
            <Columns title="날짜별 오류" unit="건" tone="danger" days={data.days.map((d) => ({ day: d.day, value: d.errors }))} />
          </div>
          <div className="cards">
            <Bars title="앱 버전" unit="대" items={data.versions} empty="기록이 없습니다." />
            <Bars title="Windows 버전" unit="대" items={data.windows} empty="기록이 없습니다." />
            <Bars title="연 화면" unit="회" items={data.screens.map((s) => ({ ...s, name: screenName(s.name) }))} empty="기록이 없습니다." />
            <Bars title="앱 언어" unit="대" items={data.languages.map((l) => ({ ...l, name: languageName(l.name) }))} empty="기록이 없습니다." />
          </div>
          <Card title="설치와 작업 결과">
            {data.tasks.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>작업</th>
                    <th className="table-number">성공</th>
                    <th className="table-number">실패</th>
                    <th className="table-number">성공률</th>
                  </tr>
                </thead>
                <tbody>
                  {data.tasks.map(({ name, ok, failed }) => (
                    <tr key={name}>
                      <td>{taskName(name)}</td>
                      <td className="table-number">{formatNumber(ok)}</td>
                      <td className="table-number" data-bad={failed > 0 || undefined}>
                        {formatNumber(failed)}
                      </td>
                      <td className="table-number">{ok + failed ? Math.round((ok / (ok + failed)) * 100) : 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="hint">기록된 작업이 없습니다.</p>
            )}
          </Card>
          <details className="card day-table">
            <summary>날짜별 숫자를 표로 보기</summary>
            <table className="table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th className="table-number">사용한 PC</th>
                  <th className="table-number">실행</th>
                  <th className="table-number">오류</th>
                </tr>
              </thead>
              <tbody>
                {data.days.toReversed().map((d) => (
                  <tr key={d.day}>
                    <td>{formatLongDay(d.day)}</td>
                    <td className="table-number">{formatNumber(d.installs)}</td>
                    <td className="table-number">{formatNumber(d.launches)}</td>
                    <td className="table-number">{formatNumber(d.errors)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </div>
  )
}
