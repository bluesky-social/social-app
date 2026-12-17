import {ToggleQueue} from '../ToggleQueue'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => (resolve = r))
  return {promise, resolve}
}

describe('ToggleQueue', () => {
  it('runs at most one mutation at a time and drops superseded taps', async () => {
    const queue = new ToggleQueue<string | undefined>()
    const firstRun = deferred<string>()
    const run = jest.fn((_prev: string | undefined, isOn: boolean) =>
      isOn ? firstRun.promise : Promise.resolve(undefined),
    )
    const onSettled = jest.fn()
    const options = {serverState: undefined, run, onSettled}

    const follow = queue.toggle(true, options)
    const unfollow = queue.toggle(false, options)
    const followAgain = queue.toggle(true, options)

    await expect(unfollow).rejects.toMatchObject({name: 'AbortError'})
    firstRun.resolve('at://follow')
    await expect(follow).resolves.toBe('at://follow')
    // same value as the mutation that just ran, so it's skipped
    await expect(followAgain).rejects.toMatchObject({name: 'AbortError'})

    expect(run).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith('at://follow')
  })

  it('feeds the confirmed server state into the next mutation', async () => {
    const queue = new ToggleQueue<string | undefined>()
    const firstRun = deferred<string>()
    const run = jest.fn((_prev: string | undefined, isOn: boolean) =>
      isOn ? firstRun.promise : Promise.resolve(undefined),
    )
    const options = {serverState: undefined, run, onSettled: jest.fn()}

    const follow = queue.toggle(true, options)
    const unfollow = queue.toggle(false, options)
    firstRun.resolve('at://follow')
    await follow
    await unfollow

    expect(run).toHaveBeenLastCalledWith('at://follow', false)
  })
})
