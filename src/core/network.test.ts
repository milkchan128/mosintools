import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whenOnline } from './network'
import { InstallError, TaskQueue } from './taskQueue'
import type { TaskRunner } from './taskQueue'
import type { TaskSpec } from '../types'

const spec = (kind: TaskSpec['kind'], target: string): TaskSpec => ({
  id: target,
  group: kind,
  kind,
  target,
  title: target,
  detail: '',
  weight: 1,
})

const failure = (code: string) => new InstallError({ reason: '', action: '', code })

function setup(run: TaskRunner, online: boolean) {
  const net = { online }
  const onWaiting = vi.fn()
  const runner = whenOnline(run, { isOnline: async () => net.online, onWaiting })
  return { net, onWaiting, queue: new TaskQueue({ runner, stopOnError: false }) }
}

describe('인터넷이 필요한 작업', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('연결될 때까지 앱을 설치하지 않는다', async () => {
    const run = vi.fn(async () => {})
    const { net, onWaiting, queue } = setup(run, false)
    queue.load([spec('finish', 'cleanup'), spec('finish', 'network'), spec('app', 'Naver.Whale')])
    void queue.run()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(run).toHaveBeenCalledTimes(1)
    expect(onWaiting).toHaveBeenLastCalledWith(true)

    net.online = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(queue.getSnapshot().map((t) => t.status)).toEqual(['done', 'done', 'done'])
    expect(onWaiting).toHaveBeenLastCalledWith(false)
  })

  it('설치 도중 끊기면 실패로 두지 않고 연결된 뒤 다시 설치한다', async () => {
    const run = vi.fn<TaskRunner>(async () => {})
    const { net, queue } = setup(run, true)
    run.mockImplementationOnce(async () => {
      net.online = false
      throw failure('MT-2104')
    })
    queue.load([spec('app', 'Naver.Whale')])
    void queue.run()
    await vi.advanceTimersByTimeAsync(5000)
    expect(queue.getSnapshot()[0].status).toBe('running')
    net.online = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(queue.getSnapshot()[0].status).toBe('done')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('인터넷과 상관없는 오류는 그대로 알린다', async () => {
    const { queue } = setup(async () => Promise.reject(failure('MT-2102')), true)
    queue.load([spec('app', 'Naver.Whale')])
    await queue.run()
    expect(queue.getSnapshot()[0].error?.code).toBe('MT-2102')
  })

  it('목록을 바꾸면 기다리기를 멈춘다', async () => {
    const run = vi.fn(async () => {})
    const { net, onWaiting, queue } = setup(run, false)
    queue.load([spec('app', 'Naver.Whale')])
    void queue.run()
    await vi.advanceTimersByTimeAsync(3000)
    queue.load([])
    net.online = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(run).not.toHaveBeenCalled()
    expect(onWaiting).toHaveBeenLastCalledWith(false)
  })
})
