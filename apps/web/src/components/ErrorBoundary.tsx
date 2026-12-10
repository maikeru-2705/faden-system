/**
 * Catches render errors below it. Without it, one broken component (a bad content entry, an unexpected
 * state) unmounts the whole app and leaves a blank page in the middle of a session.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** What to show instead; default: a message with a reload button. `null` hides the broken part. */
  fallback?: ReactNode | ((error: Error, reset: () => void) => ReactNode)
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error', error, info.componentStack)
  }

  reset = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const { fallback } = this.props
    if (typeof fallback === 'function') return fallback(error, this.reset)
    if (fallback !== undefined) return fallback
    return (
      <div className="fehlerseite" role="alert">
        <h1>Etwas ist schiefgelaufen</h1>
        <p>Die Ansicht ist abgestürzt. Das Spiel auf dem Server läuft weiter – nach dem Neuladen geht es an derselben Stelle weiter.</p>
        <button className="primaer" onClick={() => location.reload()}>
          Neu laden
        </button>
        <details>
          <summary>Technische Details</summary>
          <pre>{error.stack ?? error.message}</pre>
        </details>
      </div>
    )
  }
}
