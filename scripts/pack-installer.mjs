// 설치 창(mosin-setup.exe)과 그 안에 든 NSIS 설치 파일을 릴리스에 올릴 이름으로 모은다.
// 사람은 setup.exe를 받고, 앱의 자동 업데이트는 update.exe를 받는다.
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const name = `MosinTools_${version}_x64`
const target = join('target', 'release')
const output = join(target, 'installer')

rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
copyFileSync(join(target, 'mosin-setup.exe'), join(output, `${name}-setup.exe`))
copyFileSync(join(target, 'bundle', 'nsis', `${name}-setup.exe`), join(output, `${name}-update.exe`))
console.log(`${output}에 ${name}-setup.exe와 ${name}-update.exe를 만들었습니다.`)
