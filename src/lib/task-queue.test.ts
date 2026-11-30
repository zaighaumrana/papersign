import { describe, expect, it } from 'vitest'
import { createTaskQueue } from './task-queue'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe('bounded cancellable task queue', () => {
  it('never exceeds its configured concurrency', async () => {
    const queue = createTaskQueue(2)
    const first = deferred<number>()
    const second = deferred<number>()
    let started = 0
    let active = 0
    let maximumActive = 0

    const run = (gate: ReturnType<typeof deferred<number>>, value: number) => queue.run(async () => {
      started += 1
      active += 1
      maximumActive = Math.max(maximumActive, active)
      await gate.promise
      active -= 1
      return value
    })

    const one = run(first, 1)
    const two = run(second, 2)
    const three = queue.run(async () => {
      started += 1
      return 3
    })

    await Promise.resolve()
    expect(started).toBe(2)
    expect(queue.pendingCount).toBe(1)

    first.resolve(1)
    second.resolve(2)
    await expect(Promise.all([one, two, three])).resolves.toEqual([1, 2, 3])
    expect(maximumActive).toBe(2)
  })

  it('removes a queued task when its signal is aborted', async () => {
    const queue = createTaskQueue(1)
    const gate = deferred<number>()
    const controller = new AbortController()
    const running = queue.run(() => gate.promise)
    const queued = queue.run(async () => 42, controller.signal)

    controller.abort()
    await expect(queued).rejects.toMatchObject({ name: 'AbortError' })
    expect(queue.pendingCount).toBe(0)

    gate.resolve(7)
    await expect(running).resolves.toBe(7)
  })

  it('rejects invalid concurrency values', () => {
    expect(() => createTaskQueue(0)).toThrow(/positive integer/)
    expect(() => createTaskQueue(1.5)).toThrow(/positive integer/)
  })
})
