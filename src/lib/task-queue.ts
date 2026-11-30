type QueueEntry = {
  task: () => Promise<unknown>
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  signal?: AbortSignal
  onAbort?: EventListener
}

export function createTaskQueue(concurrency = 2) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error('Task queue concurrency must be a positive integer.')
  }

  const pending: QueueEntry[] = []
  let active = 0

  const drain = () => {
    while (active < concurrency && pending.length) {
      const entry = pending.shift()
      if (!entry) return
      if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort)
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

        const entry: QueueEntry = {
          task: () => task(),
          resolve: (value) => resolve(value as T),
          reject,
          signal,
        }
        const onAbort: EventListener = () => {
          const index = pending.indexOf(entry)
          if (index >= 0) {
            pending.splice(index, 1)
            reject(Object.assign(new Error('The queued task was cancelled.'), { name: 'AbortError' }))
          }
        }
        entry.onAbort = onAbort
        signal?.addEventListener('abort', onAbort, { once: true })
        pending.push(entry)
        drain()
      })
    },
    get activeCount() { return active },
    get pendingCount() { return pending.length },
  }
}

export const pdfTaskQueue = createTaskQueue(2)
