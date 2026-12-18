import { useUi } from '../state/UiContext'

export function Toaster() {
  const { toasts } = useUi()
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <p key={toast.id} className="toast">
          {toast.message}
        </p>
      ))}
    </div>
  )
}
