import { Component, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '../ui/Button'

interface Props { children: ReactNode; resetKey: string }
interface State { error: Error | null }

/** Keeps the app shell and navigation alive when a routed page throws. */
export class PageErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidUpdate(previous: Props): void {
    if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-[360px] items-center justify-center p-8">
        <div className="max-w-md rounded-2xl border border-rose/20 bg-rose/[0.045] p-6">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#ff8a8d]"><AlertTriangle size={13} /> Page unavailable</div>
          <h2 className="mt-2 font-display text-xl font-bold text-white">This page hit a snag.</h2>
          <p className="mt-2 text-[11px] leading-relaxed text-ghost">{this.state.error.message}</p>
          <Button className="mt-4" size="sm" variant="secondary" onClick={() => this.setState({ error: null })}><RefreshCw size={13} /> Try this page again</Button>
        </div>
      </div>
    )
  }
}
