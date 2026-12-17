type Task<TState> = {
  isOn: boolean
  run: (prevState: TState, isOn: boolean) => Promise<TState>
  resolve: (state: TState) => void
  reject: (e: unknown) => void
}

function AbortError() {
  const e = new Error()
  e.name = 'AbortError'
  return e
}

/**
 * Serializes on/off writes for one entity (like, follow, ...) so rapid taps
 * collapse into at most one in-flight and one queued mutation. Same semantics
 * as useToggleMutationQueue, but owned by the entity store, so the queue
 * outlives the component that started it (e.g. a recycled list row).
 */
export class ToggleQueue<TState> {
  private active: Task<TState> | null = null
  private queued: Task<TState> | null = null

  toggle(
    isOn: boolean,
    {
      serverState,
      run,
      onSettled,
    }: {
      /** Only read when the queue is idle; afterwards the queue tracks it. */
      serverState: TState
      run: (prevState: TState, isOn: boolean) => Promise<TState>
      onSettled: (finalState: TState) => void
    },
  ): Promise<TState> {
    return new Promise((resolve, reject) => {
      this.queued?.reject(AbortError())
      this.queued = {isOn, run, resolve, reject}
      if (!this.active) void this.drain(serverState, onSettled)
    })
  }

  private async drain(serverState: TState, onSettled: (state: TState) => void) {
    let confirmed = serverState
    try {
      while (this.queued) {
        const prev = this.active
        const next = this.queued
        this.active = next
        this.queued = null
        if (prev?.isOn === next.isOn) {
          next.reject(AbortError())
          continue
        }
        try {
          confirmed = await next.run(confirmed, next.isOn)
          next.resolve(confirmed)
        } catch (e) {
          next.reject(e)
        }
      }
    } finally {
      this.active = null
      this.queued = null
      onSettled(confirmed)
    }
  }
}
