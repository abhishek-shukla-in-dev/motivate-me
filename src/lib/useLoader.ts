import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'

export interface Loader<T> {
  data: T | undefined
  /** Re-runs the loader. Returns immediately; the new data arrives via `data`. */
  reload: () => void
}

/**
 * Loads data whenever `deps` change, or when `reload` is called. Results from
 * superseded runs are ignored. The latest `load` and `onError` are read through
 * refs, so callers don't need to list them as dependencies.
 */
export function useLoader<T>(
  load: () => Promise<T>,
  deps: DependencyList,
  onError: (error: unknown) => void,
): Loader<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [version, setVersion] = useState(0)

  const loadRef = useRef(load)
  const errorRef = useRef(onError)
  useEffect(() => {
    loadRef.current = load
    errorRef.current = onError
  })

  const runKey: DependencyList = [...deps, version]
  useEffect(() => {
    let active = true
    loadRef
      .current()
      .then((value) => {
        if (active) setData(value)
      })
      .catch((error: unknown) => {
        if (active) errorRef.current(error)
      })
    return () => {
      active = false
    }
  }, runKey)

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, reload }
}
