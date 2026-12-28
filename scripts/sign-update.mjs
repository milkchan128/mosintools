// 게시된 릴리스의 설치 파일을 받아 서명하고 updates/latest.json을 만든다.
// 서명 키는 이 PC에만 두고 저장소나 CI에는 올리지 않는다.
// 사용법: npm run release:sign
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'https://github.com/milkchan128/mosintools'
const key = process.env.MOSINTOOLS_KEY ?? join(homedir(), '.tauri', 'mosintools.key')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
// 자동 업데이트에는 설치 창이 없는 NSIS 설치 파일을 쓴다.
const name = `MosinTools_${version}_x64-update.exe`
const url = `${REPO}/releases/download/v${version}/${name}`

if (!existsSync(key)) throw new Error(`서명 키가 없습니다: ${key}`)

const download = async (address) => {
  const response = await fetch(address)
  if (!response.ok) throw new Error(`받지 못했습니다 (${response.status}): ${address}`)
  return Buffer.from(await response.arrayBuffer())
}

const installer = await download(url)
const sums = (await download(`${REPO}/releases/download/v${version}/SHA256SUMS.txt`)).toString('utf8')
const hash = createHash('sha256').update(installer).digest('hex')
if (!sums.includes(hash)) throw new Error('설치 파일이 SHA256SUMS.txt와 다릅니다.')

const folder = mkdtempSync(join(tmpdir(), 'mosintools-'))
try {
  const file = join(folder, name)
  writeFileSync(file, installer)
  const cli = join('node_modules', '@tauri-apps', 'cli', 'tauri.js')
  execFileSync(
    process.execPath,
    [cli, 'signer', 'sign', '--private-key-path', key, '--password', process.env.MOSINTOOLS_KEY_PASSWORD ?? '', '--app-version', version, file],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  const latest = {
    version,
    notes: readFileSync('updates/notes.md', 'utf8').trim(),
    pub_date: new Date().toISOString(),
    platforms: { 'windows-x86_64': { signature: readFileSync(`${file}.sig`, 'utf8'), url } },
  }
  writeFileSync('updates/latest.json', `${JSON.stringify(latest, null, 2)}\n`)
  console.log(`updates/latest.json을 만들었습니다. (${version}, ${hash})`)
} finally {
  rmSync(folder, { recursive: true, force: true })
}
