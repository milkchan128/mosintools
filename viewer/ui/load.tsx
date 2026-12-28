import { useEffect, useState } from 'react'
import type { DependencyList } from 'react'
import { CircleAlert } from 'lucide-react'

/** 값을 읽는다. 다시 읽는 동안에는 이전 값을 그대로 보여 준다. */
export function useLoad<T>(read: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: string; busy: boolean }>({ busy: true })
  useEffect(() => {
    let stopped = false
    setState((s) => ({ ...s, busy: true }))
    read().then(
      (data) => !stopped && setState({ data, busy: false }),
      (error: unknown) => !stopped && setState((s) => ({ data: s.data, error: String(error), busy: false })),
    )
    return () => {
      stopped = true
    }
  }, deps)
  return state
}

export function Failed({ reason }: { reason: string }) {
  return (
    <p className="field-error" role="alert">
      <CircleAlert aria-hidden="true" />
      {reason}
    </p>
  )
}
