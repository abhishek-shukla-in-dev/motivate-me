import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLoader, type Loader } from './useLoader'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A promise a test can finish whenever it likes. */
function later<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useLoader', () => {
  let root: Root
  let container: HTMLDivElement
  let loader: Loader<string> | undefined
  let setKey: (key: string) => void

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    loader = undefined
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function Probe(props: { load: (key: string) => Promise<string>; onError: (error: unknown) => void }) {
    const [key, set] = useState('a')
    setKey = set
    loader = useLoader(() => props.load(key), [key], props.onError)
    return <p>{loader.data ?? 'nothing yet'}</p>
  }

  async function mount(load: (key: string) => Promise<string>, onError: (error: unknown) => void = () => {}) {
    await act(async () => {
      root.render(<Probe load={load} onError={onError} />)
    })
  }

  it('has no data until the first load finishes, then has it', async () => {
    const first = later<string>()
    await mount(() => first.promise)
    expect(container.textContent).toBe('nothing yet')

    await act(async () => first.resolve('loaded'))

    expect(container.textContent).toBe('loaded')
  })

  it('loads again when what it depends on changes', async () => {
    const load = vi.fn(async (key: string) => `data for ${key}`)
    await mount(load)
    expect(container.textContent).toBe('data for a')

    await act(async () => setKey('b'))

    expect(container.textContent).toBe('data for b')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('loads again when reload is called, and keeps the old data until the new arrives', async () => {
    let n = 0
    const second = later<string>()
    await mount(async () => (++n === 1 ? 'one' : second.promise))
    expect(container.textContent).toBe('one')

    await act(async () => loader!.reload())
    expect(container.textContent).toBe('one')

    await act(async () => second.resolve('two'))
    expect(container.textContent).toBe('two')
  })

  it('ignores an old load that finishes after a newer one', async () => {
    const slow = later<string>()
    const fast = later<string>()
    const pending = { a: slow, b: fast }
    await mount((key) => pending[key as 'a' | 'b'].promise)

    await act(async () => setKey('b'))
    await act(async () => fast.resolve('fast answer'))
    await act(async () => slow.resolve('slow answer'))

    expect(container.textContent).toBe('fast answer')
  })

  it('ignores an old load that fails after a newer one', async () => {
    const slow = later<string>()
    const onError = vi.fn()
    await mount((key) => (key === 'a' ? slow.promise : Promise.resolve('b is fine')), onError)

    await act(async () => setKey('b'))
    await act(async () => slow.reject(new Error('too late')))

    expect(container.textContent).toBe('b is fine')
    expect(onError).not.toHaveBeenCalled()
  })

  it('reports a failure, and keeps what it had', async () => {
    const onError = vi.fn()
    const failure = new Error('offline')
    let fail = false
    await mount(async () => {
      if (fail) throw failure
      return 'good'
    }, onError)

    fail = true
    await act(async () => loader!.reload())

    expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(container.textContent).toBe('good')
  })

  it('says nothing and sets nothing when the page closes before the load finishes', async () => {
    const pending = later<string>()
    const onError = vi.fn()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    await mount(() => pending.promise, onError)

    await act(async () => root.unmount())
    await pending.resolve('too late')
    await Promise.resolve()

    expect(onError).not.toHaveBeenCalled()
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('keeps quiet about a failure after the page closes', async () => {
    const pending = later<string>()
    const onError = vi.fn()
    await mount(() => pending.promise, onError)

    await act(async () => root.unmount())
    pending.reject(new Error('late'))
    await Promise.resolve()
    await Promise.resolve()

    expect(onError).not.toHaveBeenCalled()
  })

  it('always uses the newest error handler without loading again', async () => {
    const load = vi.fn(async () => {
      throw new Error('nope')
    })
    const first = vi.fn()
    const second = vi.fn()
    await mount(load, first)
    expect(first).toHaveBeenCalledTimes(1)

    await act(async () => {
      root.render(<Probe load={load} onError={second} />)
    })
    expect(load).toHaveBeenCalledTimes(1)

    await act(async () => loader!.reload())
    expect(second).toHaveBeenCalledTimes(1)
    expect(first).toHaveBeenCalledTimes(1)
  })
})
