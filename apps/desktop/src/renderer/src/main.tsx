import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@fontsource-variable/space-grotesk'
import '@fontsource/silkscreen'
import '@fontsource/jetbrains-mono/400.css'
import './styles.css'
import { App } from './App'
import { queryClient } from './lib/query-client'
import { SessionCache } from './lib/session-cache'
import { TooltipProvider } from './components/ui/Tooltip'

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center bg-void p-8">
          <div className="max-w-lg rounded-2xl border border-rose/20 bg-rose/[0.05] p-6">
            <h1 className="font-display text-xl font-bold text-white">RiftPilot hit an interface error</h1>
            <p className="mt-2 text-sm leading-relaxed text-ghost">{this.state.error.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-400"
            >
              Reload the desktop app
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={250}>
          <SessionCache />
          <App />
          <Toaster
            theme="dark"
            position="bottom-right"
            toastOptions={{
              style: {
                background: '#12121b',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#f2f0f8',
                borderRadius: '14px',
              },
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
