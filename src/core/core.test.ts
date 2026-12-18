import { beforeEach, describe, expect, it } from 'vitest'
import { appIcon } from '../components/AppIcon'
import { apps, categories } from '../data/catalog'
import { defaultConfig } from '../data/prefs'
import { setDevice } from '../state/device'
import { installSampleDevice, sampleDisks, samplePc } from '../test/fixtures'
import type { Task, TaskSpec } from '../types'
import { setupTasks } from './buildTasks'
import { eraseSummary, planErase, planReplaceWindows, selectedDisk } from './diskPlan'
import { formatGb, formatLeft, formatMb, formatTime } from './format'
import { channelName, firmwareEdition, formatKey } from './license'
import { filledCount, layMosaic } from './mosaic'
import { InstallError, summarize, TaskQueue } from './taskQueue'
import { validateAccountName, validateDisk, validateIso, validatePcName } from './validate'

const [system, storage, usb] = sampleDisks
const roles = (list: { role: string }[]) => list.map((p) => p.role)

beforeEach(installSampleDevice)

describe('앱 목록', () => {
  it('모든 앱에 아이콘이 있다', () => {
    expect(apps.filter((a) => !appIcon(a.id)).map((a) => a.id)).toEqual([])
  })
  it('ID로 winget 저장소와 Microsoft Store를 구분할 수 있다', () => {
    expect(apps.filter((a) => !a.id.includes('.') && !/^XP[A-Z0-9]{12}$/.test(a.id)).map((a) => a.id)).toEqual([])
  })
  it('같은 앱을 두 번 넣지 않고, 빈 분류가 없다', () => {
    expect(new Set(apps.map((a) => a.id)).size).toBe(apps.length)
    expect(categories.filter((c) => !apps.some((a) => a.category === c.id))).toEqual([])
  })
})

describe('정품 인증', () => {
  it('붙여 넣은 제품 키를 다섯 자리씩 끊는다', () => {
    expect(formatKey(' aaaaa bbbbb-ccccc\nddddd12345 ')).toBe('AAAAA-BBBBB-CCCCC-DDDDD-12345')
    expect(formatKey('aaaaab')).toBe('AAAAA-B')
    expect(formatKey('')).toBe('')
  })
  it('메인보드 키 설명에서 에디션을 찾고, 모르는 형식은 비워 둔다', () => {
    expect(firmwareEdition('[4.0] Professional OEM:DM')).toBe('Professional')
    expect(firmwareEdition('[4.0] CoreSingleLanguage OEM:DM')).toBe('CoreSingleLanguage')
    expect(firmwareEdition('')).toBe('')
    expect(channelName('OEM:DM')).toContain('OEM')
  })
})

describe('마무리 화면의 모자이크', () => {
  it('진행률만큼 아래부터 채우고 끝나면 빈칸이 없다', () => {
    const mosaic = layMosaic(1920, 1080)
    const { columns, rows, size, order } = mosaic
    expect(new Set(order).size).toBe(columns * rows)
    expect(columns * size).toBeGreaterThanOrEqual(1920)
    expect(Math.floor(order[0] / columns)).toBeGreaterThan(rows - 4)
    expect(Math.floor(order[order.length - 1] / columns)).toBeLessThan(4)
    expect([0, 1].map((p) => filledCount(mosaic, p))).toEqual([0, order.length])
  })
})

describe('디스크 삭제 범위', () => {
  it('Windows 파티션만 지우면 C:만 삭제 대상이다', () => {
    const { erased, kept } = eraseSummary(planErase(system, 'windows'))
    expect(erased.map((p) => p.letter)).toEqual(['C:'])
    expect(kept.some((p) => p.letter === 'D:')).toBe(true)
  })
  it('지금 디스크를 전부 지울 때는 부팅에 쓰는 EFI만 남긴다', () => {
    const { erased, kept } = eraseSummary(planErase(system, 'disk'))
    expect(roles(kept)).toEqual(['efi'])
    expect(roles(erased)).toEqual(['windows', 'recovery', 'data'])
  })
  it('지금 Windows가 없는 디스크는 범위와 상관없이 EFI까지 모두 삭제 대상이다', () => {
    expect(eraseSummary(planErase(storage, 'windows')).kept).toHaveLength(0)
  })
  it('C:만 새로 설치하면 다른 파티션은 그대로다', () => {
    expect(planReplaceWindows(system).filter((p) => p.fate === 'new').map((p) => p.letter)).toEqual(['C:'])
  })
  it('고르지 않았으면 지금 Windows가 있는 디스크를 쓰고, 설치할 수 없는 디스크는 막는다', () => {
    expect(selectedDisk({ diskId: '' })).toBe(system)
    expect(validateDisk(defaultConfig)).toBeUndefined()
    expect(validateDisk({ ...defaultConfig, diskId: usb.id })).toBe(usb.blocked)
    setDevice({ disks: [] })
    expect(validateDisk(defaultConfig)).toBeTruthy()
  })
  it('UEFI로 켜지 않은 PC는 첫 단계에서 막는다', () => {
    setDevice({ pc: { ...samplePc, uefi: false } })
    expect(validateIso(defaultConfig)).toContain('UEFI')
  })
})

describe('새 Windows에서 할 일', () => {
  const targets = (driverMode: typeof defaultConfig.driverMode, appIds = ['Git.Git', '없는 앱']) =>
    setupTasks({ appIds, driverMode, refreshDesktop: false }).map((t) => t.target)
  it('고른 드라이버 방법에 맞는 작업만 앱보다 먼저 한다', () => {
    expect(targets('auto')).toEqual(['desktop', 'cleanup', 'driver-restore', 'network', 'driver-update', 'Git.Git'])
    expect(targets('backup')).toEqual(['desktop', 'cleanup', 'driver-restore', 'network', 'Git.Git'])
    expect(targets('windows-update')).toEqual(['desktop', 'cleanup', 'network', 'driver-update', 'Git.Git'])
    expect(targets('none')).toEqual(['desktop', 'cleanup', 'network', 'Git.Git'])
  })
  it('받을 것이 없으면 인터넷을 기다리지 않는다', () => {
    expect(targets('backup', [])).toEqual(['desktop', 'cleanup', 'driver-restore'])
  })
  it('화면 설정을 바꿨으면 탐색기를 다시 연다', () => {
    expect(setupTasks({ appIds: [], driverMode: 'none', refreshDesktop: true })[0].target).toBe('desktop-refresh')
  })
})

const spec = (id: string): TaskSpec => ({
  id,
  group: 'app',
  kind: 'app',
  target: id,
  title: id,
  detail: '',
  weight: 10,
})
const failFirst = (id: string) => async (task: Task) => {
  if (task.id === id && task.attempts === 1) {
    throw new InstallError({ reason: 'r', action: 'a', code: 'c' })
  }
}
const statuses = (queue: TaskQueue) => queue.getSnapshot().map((t) => t.status)

describe('작업 큐', () => {
  it('준비 단계는 실패하면 멈추고, 재시도하면 끝까지 이어진다', async () => {
    const queue = new TaskQueue({ runner: failFirst('b'), stopOnError: true })
    queue.load(['a', 'b', 'c'].map(spec))
    await queue.run()
    expect(statuses(queue)).toEqual(['done', 'failed', 'waiting'])
    await queue.retry(['b'])
    expect(statuses(queue)).toEqual(['done', 'done', 'done'])
  })
  it('앱 설치는 하나가 실패해도 나머지를 계속한다', async () => {
    const queue = new TaskQueue({ runner: failFirst('a'), stopOnError: false })
    queue.load(['a', 'b'].map(spec))
    await queue.run()
    expect(statuses(queue)).toEqual(['failed', 'done'])
    expect(summarize(queue.getSnapshot())).toMatchObject({ done: 1, failed: 1, finished: true })
  })
  it('새 목록을 불러오면 이전 실행이 결과를 덮어쓰지 않는다', async () => {
    let release = () => {}
    const queue = new TaskQueue({
      runner: () => new Promise((resolve) => (release = resolve)),
      stopOnError: true,
    })
    queue.load([spec('a')])
    const old = queue.run()
    queue.load([spec('b')])
    release()
    await old
    expect(statuses(queue)).toEqual(['waiting'])
  })
})

describe('입력값과 표기', () => {
  it('계정 이름과 PC 이름을 검사한다', () => {
    expect(validateAccountName({ account: 'local', accountName: ' ' })).toBeTruthy()
    expect(validateAccountName({ account: 'local', accountName: '민지' })).toBeUndefined()
    expect(validateAccountName({ account: 'microsoft', accountName: '' })).toBeUndefined()
    expect(validatePcName('MY-PC')).toBeUndefined()
    expect(validatePcName('내 PC')).toBeTruthy()
  })
  it('용량과 한국 시각을 표기한다', () => {
    expect(formatGb(0.1)).toBe('102MB')
    expect(formatMb(5840)).toBe('5.7GB')
    expect([20, 150, 4500].map(formatLeft)).toEqual(['1분 안에 끝남', '약 3분 남음', '약 1시간 15분 남음'])
    expect(formatTime(new Date('2026-01-01T00:00:00Z'))).toBe('09:00:00')
  })
})
