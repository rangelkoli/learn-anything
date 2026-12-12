import { useMemo, useRef } from 'react'

/**
 * One set of functions that stays the same object for the life of the component and always calls the
 * newest `handlers`. A memoized child given these does not render again just because its parent did.
 */
export function useStableHandlers(handlers) {
  const latest = useRef(handlers)
  latest.current = handlers
  return useMemo(
    () => Object.fromEntries(Object.keys(handlers).map((name) => [name, (...args) => latest.current[name](...args)])),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
}
