import { beforeEach, describe, expect, it } from 'vitest'
import { appIcon } from '../components/AppIcon'
import { apps } from '../data/catalog'
import { defaultConfig } from '../data/prefs'
import { setDevice } from '../state/device'
import { installSampleDevice, sampleDisks, samplePc } from '../test/fixtures'
import type { Task, TaskSpec } from '../types'
import { setupTasks } from './buildTasks'
import { eraseSummary, planErase, planReplaceWindows, selectedDisk } from './diskPlan'
import { formatGb, formatMb, formatTime } from './format'
import { InstallError, summarize, TaskQueue } from './taskQueue'
import { validateAccountName, validateDisk, validateIso, validatePcName } from './validate'

const [system, storage, usb] = sampleDisks
const roles = (list: { role: string }[]) => list.map((p) => p.role)

beforeEach(installSampleDevice)

it('모든 앱에 아이콘이 있다', () => {
  expect(apps.filter((a) => !appIcon(a.id)).map((a) => a.id)).toEqual([])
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
  const targets = (driverMode: typeof defaultConfig.driverMode) =>
    setupTasks({ appIds: ['Git.Git', '없는 앱'], driverMode }).map((t) => t.target)
  it('고른 드라이버 방법에 맞는 작업만 앱보다 먼저 한다', () => {
    expect(targets('auto')).toEqual(['cleanup', 'driver-restore', 'driver-update', 'Git.Git'])
    expect(targets('backup')).toEqual(['cleanup', 'driver-restore', 'Git.Git'])
    expect(targets('windows-update')).toEqual(['cleanup', 'driver-update', 'Git.Git'])
    expect(targets('none')).toEqual(['cleanup', 'Git.Git'])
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
    expect(formatTime(new Date('2026-01-01T00:00:00Z'))).toBe('09:00:00')
  })
})
