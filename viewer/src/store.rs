//! 내려받은 기록을 두는 SQLite. 통계는 모두 여기서 계산한다.

use rusqlite::{params, Connection, Result, Row};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;

const DAY: i64 = 86_400_000;
/// 날짜는 한국 시간으로 나눈다.
const KST: i64 = 9 * 3_600_000;
/// 사용자에게 알린 보관 기간. 중계 서버와 같다.
const KEEP_DAYS: i64 = 90;
const LOG_PAGE: i64 = 200;

#[derive(Debug, Deserialize)]
pub struct Batch {
    pub seq: i64,
    received: i64,
    install: String,
    version: String,
    events: Vec<Event>,
}

#[derive(Debug, Deserialize)]
struct Event {
    at: i64,
    kind: String,
    level: Option<String>,
    name: Option<String>,
    code: Option<String>,
    message: Option<String>,
    data: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct Day {
    /// 1970-01-01부터 센 한국 날짜
    day: i64,
    installs: i64,
    launches: i64,
    errors: i64,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Count {
    name: String,
    count: i64,
}

#[derive(Debug, Serialize)]
pub struct Task {
    name: String,
    ok: i64,
    failed: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    installs: i64,
    new_installs: i64,
    launches: i64,
    errors: i64,
    /// 고른 기간 바로 앞의 같은 길이 기간. 증감을 비교할 때 쓴다.
    previous: Previous,
    days: Vec<Day>,
    versions: Vec<Count>,
    windows: Vec<Count>,
    languages: Vec<Count>,
    screens: Vec<Count>,
    tasks: Vec<Task>,
}

#[derive(Debug, Serialize)]
pub struct Previous {
    installs: i64,
    launches: i64,
    errors: i64,
}

#[derive(Debug, Serialize)]
pub struct Problem {
    key: String,
    kind: String,
    code: Option<String>,
    name: Option<String>,
    message: Option<String>,
    count: i64,
    installs: i64,
    first: i64,
    last: i64,
    versions: String,
    resolved: bool,
    /// 해결했다고 표시한 뒤에 다시 생겼는지
    returned: bool,
}

#[derive(Debug, Serialize)]
pub struct Entry {
    id: i64,
    at: i64,
    install: String,
    version: String,
    kind: String,
    level: Option<String>,
    name: Option<String>,
    code: Option<String>,
    message: Option<String>,
    data: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct Filter {
    #[serde(default)]
    query: String,
    /// 빈 값이면 모두, 아니면 error·log·usage
    #[serde(default)]
    kind: String,
    #[serde(default)]
    install: String,
    /// 오류 묶음의 key
    #[serde(default)]
    problem: String,
    /// 이 시각과 번호보다 앞선 것만
    before: Option<(i64, i64)>,
}

#[derive(Debug, Serialize)]
pub struct Install {
    id: String,
    version: String,
    first: i64,
    last: i64,
    launches: i64,
    errors: i64,
    /// 마지막으로 켰을 때의 PC 정보(JSON)
    pc: Option<String>,
}

pub struct Store(Connection);

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::prepare(Connection::open(path)?)
    }

    fn prepare(db: Connection) -> Result<Self> {
        db.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS events (
               id INTEGER PRIMARY KEY, seq INTEGER NOT NULL, at INTEGER NOT NULL, received INTEGER NOT NULL,
               install TEXT NOT NULL, version TEXT NOT NULL, kind TEXT NOT NULL, level TEXT, name TEXT, code TEXT,
               message TEXT, data TEXT, problem TEXT
             );
             CREATE INDEX IF NOT EXISTS events_at ON events (at);
             CREATE INDEX IF NOT EXISTS events_install ON events (install, at);
             CREATE INDEX IF NOT EXISTS events_problem ON events (problem, at) WHERE problem IS NOT NULL;
             CREATE TABLE IF NOT EXISTS resolved (problem TEXT PRIMARY KEY, at INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value INTEGER NOT NULL);",
        )?;
        Ok(Self(db))
    }

    pub fn meta(&self, name: &str) -> i64 {
        self.0.query_row("SELECT value FROM meta WHERE name = ?", [name], |r| r.get(0)).unwrap_or(0)
    }

    pub fn set_meta(&self, name: &str, value: i64) -> Result<()> {
        self.0.execute("INSERT OR REPLACE INTO meta VALUES (?, ?)", params![name, value]).map(|_| ())
    }

    /// 묶음을 저장하고 어디까지 받았는지 함께 적는다. 도중에 꺼져도 빠지거나 겹치지 않는다.
    pub fn add(&mut self, batches: &[Batch]) -> Result<usize> {
        let transaction = self.0.transaction()?;
        let mut added = 0;
        let mut cursor: i64 = 0;
        {
            let mut insert = transaction.prepare(
                "INSERT INTO events (seq, at, received, install, version, kind, level, name, code, message, data, problem)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )?;
            for batch in batches {
                for e in &batch.events {
                    // 사용자 PC의 시계가 앞서 있어도 미래의 기록이 생기지 않게 한다.
                    let at = e.at.clamp(batch.received - KEEP_DAYS * DAY, batch.received);
                    insert.execute(params![
                        batch.seq,
                        at,
                        batch.received,
                        batch.install,
                        batch.version,
                        e.kind,
                        e.level,
                        e.name,
                        e.code,
                        e.message,
                        e.data.as_ref().map(Value::to_string),
                        problem_key(e),
                    ])?;
                    added += 1;
                }
                cursor = cursor.max(batch.seq);
            }
        }
        if cursor > 0 {
            transaction.execute("INSERT OR REPLACE INTO meta VALUES ('cursor', ?)", [cursor])?;
        }
        transaction.commit()?;
        Ok(added)
    }

    /// 사용자에게 알린 보관 기간이 지난 기록을 지운다.
    pub fn prune(&self, now: i64) -> Result<usize> {
        self.0.execute("DELETE FROM events WHERE received < ?", [now - KEEP_DAYS * DAY])
    }

    fn counts(&self, sql: &str, from: i64) -> Result<Vec<Count>> {
        self.0.prepare(sql)?.query_map([from], |r| Ok(Count { name: r.get(0)?, count: r.get(1)? }))?.collect()
    }

    fn totals(&self, from: i64, to: i64) -> Result<Previous> {
        self.0.query_row(
            "SELECT COUNT(DISTINCT install), COUNT(CASE kind WHEN 'start' THEN 1 END), COUNT(problem)
             FROM events WHERE at >= ? AND at < ?",
            [from, to],
            |r| Ok(Previous { installs: r.get(0)?, launches: r.get(1)?, errors: r.get(2)? }),
        )
    }

    pub fn overview(&self, now: i64, span: i64) -> Result<Overview> {
        let today = (now + KST).div_euclid(DAY);
        let first = today - span + 1;
        let from = first * DAY - KST;
        let total = self.totals(from, i64::MAX)?;
        let mut days: Vec<Day> = (first..=today).map(|day| Day { day, installs: 0, launches: 0, errors: 0 }).collect();
        let mut query = self.0.prepare(
            "SELECT (at + ?1) / ?2 AS day, COUNT(DISTINCT install), COUNT(CASE kind WHEN 'start' THEN 1 END), COUNT(problem)
             FROM events WHERE at >= ?3 GROUP BY day",
        )?;
        let found = query.query_map([KST, DAY, from], |r| {
            Ok(Day { day: r.get(0)?, installs: r.get(1)?, launches: r.get(2)?, errors: r.get(3)? })
        })?;
        for day in found {
            let day = day?;
            if let Some(slot) = days.iter_mut().find(|d| d.day == day.day) {
                *slot = day;
            }
        }
        // PC마다 마지막으로 보낸 값 하나만 센다.
        let latest = |field: &str| {
            format!(
                "SELECT value, COUNT(*) FROM (
                   SELECT {field} AS value, MAX(at) FROM events WHERE at >= ? AND kind = 'start' GROUP BY install
                 ) WHERE value IS NOT NULL GROUP BY value ORDER BY 2 DESC, 1 DESC"
            )
        };
        let tasks = self
            .0
            .prepare(
                "SELECT name, COUNT(CASE WHEN data ->> 'ok' = 1 THEN 1 END), COUNT(CASE WHEN data ->> 'ok' = 0 THEN 1 END)
                 FROM events WHERE at >= ? AND kind = 'task' AND name IS NOT NULL
                 GROUP BY name ORDER BY COUNT(*) DESC, name LIMIT 100",
            )?
            .query_map([from], |r| Ok(Task { name: r.get(0)?, ok: r.get(1)?, failed: r.get(2)? }))?
            .collect::<Result<_>>()?;
        Ok(Overview {
            installs: total.installs,
            new_installs: self.0.query_row(
                "SELECT COUNT(*) FROM (SELECT 1 FROM events GROUP BY install HAVING MIN(at) >= ?)",
                [from],
                |r| r.get(0),
            )?,
            launches: total.launches,
            errors: total.errors,
            previous: self.totals(from - span * DAY, from)?,
            days,
            versions: self.counts(&latest("version"), from)?,
            windows: self.counts(&latest("data ->> 'windows'"), from)?,
            languages: self.counts(&latest("data ->> 'language'"), from)?,
            screens: self.counts(
                "SELECT name, COUNT(*) FROM events WHERE at >= ? AND kind = 'screen' AND name IS NOT NULL
                 GROUP BY name ORDER BY 2 DESC",
                from,
            )?,
            tasks,
        })
    }

    pub fn problems(&self) -> Result<Vec<Problem>> {
        self.0
            .prepare(
                "SELECT e.problem, e.kind, e.code, e.name, e.message, COUNT(*), COUNT(DISTINCT e.install),
                        MIN(e.at), MAX(e.at), GROUP_CONCAT(DISTINCT e.version), r.at
                 FROM events e LEFT JOIN resolved r ON r.problem = e.problem
                 WHERE e.problem IS NOT NULL GROUP BY e.problem ORDER BY 9 DESC",
            )?
            .query_map([], |r| {
                let last: i64 = r.get(8)?;
                let resolved: Option<i64> = r.get(10)?;
                Ok(Problem {
                    key: r.get(0)?,
                    kind: r.get(1)?,
                    code: r.get(2)?,
                    name: r.get(3)?,
                    message: r.get(4)?,
                    count: r.get(5)?,
                    installs: r.get(6)?,
                    first: r.get(7)?,
                    last,
                    versions: r.get(9)?,
                    resolved: resolved.is_some_and(|at| at >= last),
                    returned: resolved.is_some_and(|at| at < last),
                })
            })?
            .collect()
    }

    pub fn resolve(&self, key: &str, resolved: bool, now: i64) -> Result<()> {
        if resolved {
            self.0.execute("INSERT OR REPLACE INTO resolved VALUES (?, ?)", params![key, now])?;
        } else {
            self.0.execute("DELETE FROM resolved WHERE problem = ?", [key])?;
        }
        Ok(())
    }

    pub fn entries(&self, filter: &Filter) -> Result<Vec<Entry>> {
        let (at, id) = filter.before.unwrap_or((i64::MAX, i64::MAX));
        let like = format!("%{}%", filter.query.replace('\\', r"\\").replace('%', r"\%").replace('_', r"\_"));
        self.0
            .prepare(
                r"SELECT id, at, install, version, kind, level, name, code, message, data FROM events
                  WHERE (at, id) < (?1, ?2)
                    AND (?3 = '' OR install = ?3) AND (?4 = '' OR problem = ?4)
                    AND CASE ?5 WHEN '' THEN 1 WHEN 'error' THEN problem IS NOT NULL
                        WHEN 'log' THEN kind = 'log' ELSE kind IN ('start', 'screen', 'task') END
                    AND (?6 = '%%' OR COALESCE(message, '') || ' ' || COALESCE(name, '') || ' ' || COALESCE(code, '') LIKE ?6 ESCAPE '\')
                  ORDER BY at DESC, id DESC LIMIT ?7",
            )?
            .query_map(params![at, id, filter.install, filter.problem, filter.kind, like, LOG_PAGE], entry)?
            .collect()
    }

    pub fn installs(&self) -> Result<Vec<Install>> {
        self.0
            .prepare(
                "SELECT install, MIN(at), MAX(at), COUNT(CASE kind WHEN 'start' THEN 1 END), COUNT(problem),
                   (SELECT version FROM events v WHERE v.install = e.install ORDER BY at DESC, id DESC LIMIT 1),
                   (SELECT data FROM events s WHERE s.install = e.install AND s.kind = 'start' ORDER BY at DESC, id DESC LIMIT 1)
                 FROM events e GROUP BY install ORDER BY 3 DESC",
            )?
            .query_map([], |r| {
                Ok(Install {
                    id: r.get(0)?,
                    first: r.get(1)?,
                    last: r.get(2)?,
                    launches: r.get(3)?,
                    errors: r.get(4)?,
                    version: r.get(5)?,
                    pc: r.get(6)?,
                })
            })?
            .collect()
    }
}

fn entry(r: &Row) -> Result<Entry> {
    Ok(Entry {
        id: r.get(0)?,
        at: r.get(1)?,
        install: r.get(2)?,
        version: r.get(3)?,
        kind: r.get(4)?,
        level: r.get(5)?,
        name: r.get(6)?,
        code: r.get(7)?,
        message: r.get(8)?,
        data: r.get(9)?,
    })
}

/// 같은 오류끼리 묶는 값. 용량이나 번호만 다른 오류는 같은 것으로 본다.
fn problem_key(event: &Event) -> Option<String> {
    if event.kind != "error" && event.kind != "crash" {
        return None;
    }
    let first_line = event.message.as_deref().unwrap_or_default().lines().next().unwrap_or_default();
    let mut message = String::new();
    for c in first_line.chars().take(300) {
        if !c.is_ascii_digit() {
            message.push(c);
        } else if !message.ends_with('#') {
            message.push('#');
        }
    }
    let text = |value: &Option<String>| value.clone().unwrap_or_default();
    Some([&event.kind, &text(&event.code), &text(&event.name), &message].map(String::as_str).join("|"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NOW: i64 = 1_798_460_000_000;

    fn store(batches: Value) -> Store {
        let mut store = Store::prepare(Connection::open_in_memory().unwrap()).unwrap();
        store.add(&serde_json::from_value::<Vec<Batch>>(batches).unwrap()).unwrap();
        store
    }

    fn sample() -> Store {
        store(json!([
            {"seq": 3, "received": NOW, "install": "a", "version": "0.6.0", "events": [
                {"at": NOW - 1000, "kind": "start", "data": {"windows": "Windows 11 Pro", "language": "ko"}},
                {"at": NOW - 900, "kind": "task", "name": "app:7zip", "data": {"ok": true}},
                {"at": NOW - 800, "kind": "task", "name": "app:7zip", "data": {"ok": false}},
                {"at": NOW - 700, "kind": "error", "code": "MT-1", "message": "20GB 부족"},
                {"at": NOW + DAY, "kind": "log", "level": "info", "message": "100% 완료"},
            ]},
            {"seq": 5, "received": NOW, "install": "b", "version": "0.6.1", "events": [
                {"at": NOW - DAY, "kind": "error", "code": "MT-1", "message": "3GB 부족"},
                {"at": NOW - 10 * DAY, "kind": "start", "data": {"windows": "Windows 10 Pro"}},
            ]},
        ]))
    }

    #[test]
    fn counts_by_korean_day() {
        let store = sample();
        let view = store.overview(NOW, 7).unwrap();
        assert_eq!((view.installs, view.new_installs, view.launches, view.errors), (2, 1, 1, 2));
        assert_eq!((view.previous.installs, view.previous.launches), (1, 1));
        assert_eq!(view.days.len(), 7);
        assert_eq!(view.days.iter().map(|d| d.errors).collect::<Vec<_>>(), [0, 0, 0, 0, 0, 1, 1]);
        assert_eq!(view.versions, [Count { name: "0.6.0".into(), count: 1 }]);
        assert_eq!((view.tasks[0].ok, view.tasks[0].failed), (1, 1));
        assert_eq!(store.meta("cursor"), 5);
    }

    #[test]
    fn groups_problems_and_notices_returns() {
        let store = sample();
        let problems = store.problems().unwrap();
        assert_eq!((problems.len(), problems[0].count, problems[0].installs), (1, 2, 2));
        let key = problems[0].key.clone();
        store.resolve(&key, true, NOW).unwrap();
        assert!(store.problems().unwrap()[0].resolved);
        store.resolve(&key, true, NOW - DAY).unwrap();
        assert!(store.problems().unwrap()[0].returned);
    }

    #[test]
    fn filters_entries() {
        let store = sample();
        let find = |filter: Filter| store.entries(&filter).unwrap();
        let all = find(Filter::default());
        assert_eq!(all.len(), 7);
        // 앞선 시계는 받은 시각으로 맞춘다.
        assert_eq!(all[0].at, NOW);
        assert_eq!(find(Filter { before: Some((all[1].at, all[1].id)), ..Default::default() }).len(), 5);
        assert_eq!(find(Filter { query: "0%".into(), ..Default::default() }).len(), 1);
        assert_eq!(find(Filter { kind: "error".into(), install: "b".into(), ..Default::default() }).len(), 1);
        assert_eq!(store.installs().unwrap()[0].id, "a");
        assert_eq!(store.prune(NOW + 91 * DAY).unwrap(), 7);
    }
}
