// 동의한 사용자의 앱이 보낸 기록을 받아 두었다가 뷰어 앱에 넘긴다.
// IP 주소는 요청 수를 제한할 때만 쓰고 저장하지 않는다.

const MAX_BODY = 64 * 1024
const MAX_EVENTS = 200
const PAGE = 100
const KEEP_DAYS = 90
const KEEP_ROWS = 100_000
const KINDS = new Set(['start', 'screen', 'task', 'log', 'error', 'crash'])
const ID = /^[0-9a-f]{32}$/

const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
const isText = (value, max) => typeof value === 'string' && value.length <= max

/** 아는 값만 남긴다. 형식이 다르면 null이다. */
export function clean(batch) {
  if (typeof batch !== 'object' || batch === null) return null
  const { id, install, version, events } = batch
  if (!ID.test(id) || !ID.test(install) || !isText(version, 20)) return null
  if (!Array.isArray(events) || !events.length || events.length > MAX_EVENTS) return null
  const kept = []
  for (const event of events) {
    if (typeof event !== 'object' || event === null || !KINDS.has(event.kind) || !Number.isSafeInteger(event.at)) return null
    const next = { at: event.at, kind: event.kind }
    for (const [name, max] of [['level', 10], ['name', 200], ['code', 20], ['message', 4000]]) {
      if (event[name] === undefined || event[name] === null) continue
      if (!isText(event[name], max)) return null
      next[name] = event[name]
    }
    if (typeof event.data === 'object' && event.data !== null) next.data = event.data
    kept.push(next)
  }
  return { id, install, version, events: kept }
}

/** 크기를 속인 요청도 정해 둔 만큼만 읽는다. */
async function readBody(request) {
  if (!request.body) return null
  const chunks = []
  let size = 0
  for await (const chunk of request.body) {
    size += chunk.byteLength
    if (size > MAX_BODY) return null
    chunks.push(chunk)
  }
  return new Blob(chunks).text()
}

async function isAdmin(request, env) {
  if (!env.ADMIN_KEY) return false
  const given = request.headers.get('authorization') ?? ''
  const digest = (text) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  const [a, b] = await Promise.all([digest(given), digest(`Bearer ${env.ADMIN_KEY}`)])
  return crypto.subtle.timingSafeEqual(a, b)
}

async function receive(request, env) {
  const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })
  if (!success) return json({ error: 'too many requests' }, 429)
  const text = await readBody(request)
  if (text === null) return json({ error: 'too large' }, 413)
  let batch = null
  try {
    batch = clean(JSON.parse(text))
  } catch {
    // JSON이 아니면 아래에서 거절한다.
  }
  if (!batch) return json({ error: 'invalid' }, 400)
  // 응답을 받지 못한 앱이 다시 보내도 한 번만 남는다.
  await env.DB.prepare('INSERT OR IGNORE INTO batches (id, received, body) VALUES (?, ?, ?)')
    .bind(batch.id, Date.now(), JSON.stringify(batch))
    .run()
  return json({ ok: true }, 202)
}

async function list(request, env) {
  if (!(await isAdmin(request, env))) return json({ error: 'unauthorized' }, 401)
  const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
  if (!Number.isSafeInteger(after) || after < 0) return json({ error: 'invalid' }, 400)
  const { results } = await env.DB.prepare('SELECT seq, received, body FROM batches WHERE seq > ? ORDER BY seq LIMIT ?')
    .bind(after, PAGE)
    .all()
  return json({
    batches: results.map(({ seq, received, body }) => ({ seq, received, ...JSON.parse(body) })),
    more: results.length === PAGE,
  })
}

export default {
  async fetch(request, env) {
    const route = `${request.method} ${new URL(request.url).pathname}`
    if (route === 'POST /v1/batches') return receive(request, env)
    if (route === 'GET /v1/batches') return list(request, env)
    return json({ error: 'not found' }, 404)
  },

  async scheduled(_event, env) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM batches WHERE received < ?').bind(Date.now() - KEEP_DAYS * 86_400_000),
      env.DB.prepare('DELETE FROM batches WHERE seq <= (SELECT MAX(seq) FROM batches) - ?').bind(KEEP_ROWS),
    ])
  },
}
