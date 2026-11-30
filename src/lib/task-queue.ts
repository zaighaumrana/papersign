type QueueEntry<T> = {
  task: () => Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
  signal?: AbortSignal
  onAbort?: () => void
}

export function createTaskQueue(concurrency = 2) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error('Task queue concurrency must be a positive integer.')
  }

  const pending: QueueEntry<unknown>[] = []
  let active = 0

  const drain = () => {
    while (active < concurrency && pending.length) {
      const entry = pending.shift()
      if (!entry) return
      entry.signal?.removeEventListener('abort', entry.onAbort as EventListener)
      if (entry.signal?.aborted) {
        entry.reject(Object.assign(new Error('The queued task was cancelled.'), { name: 'AbortError' }))
        continue
      }

      active += 1
      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          active -= 1
          drain()
        })
    }
  }

  return {
    run<T>(task: () => Promise<T>, signal?: AbortSignal) {
      return new Promise<T>((resolve, reject) => {
        if (signal?.aborted) {
          reject(Object.assign(new Error('The queued task was cancelled.'), { name: 'AbortError' }))
          return
        }

        const entry: QueueEntry<T> = { task, resolve, reject, signal }
        const onAbort = () => {
          const index = pending.indexOf(entry as QueueEntry<unknown>)
          if (index >= 0) {
            pending.splice(index, 1)
            reject(Object.assign(new Error('The queued task was cancelled.'), { name: 'AbortError' }))
          }
        }
        entry.onAbort = onAbort
        signal?.addEventListener('abort', onAbort, { once: true })
        pending.push(entry as QueueEntry<unknown>)
        drain()
      })
    },
    get activeCount() { return active },
    get pendingCount() { return pending.length },
  }
}

export const pdfTaskQueue = createTaskQueue(2)
