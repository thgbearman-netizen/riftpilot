import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAppStore } from '../../store/app-store'
import { Sidebar } from './Sidebar'
import { NavRail } from './NavRail'
import { Titlebar } from './Titlebar'
import { TopBar } from './TopBar'
import { CommandPalette } from './CommandPalette'
import { PageErrorBoundary } from '../system/PageErrorBoundary'

export function AppShell() {
  const location = useLocation()
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed)
  const setCommandOpen = useAppStore((state) => state.setCommandOpen)
  const reduceMotion = useAppStore((state) => state.session?.user.preferences.reduceMotion ?? false)
  const theme = useAppStore((state) => state.session?.user.preferences.theme ?? 'rift-arcade')
  const density = useAppStore((state) => state.session?.user.preferences.density ?? 'comfortable')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.dataset.density = density
  }, [theme, density])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [location.pathname, location.search])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setCommandOpen])

  return (
    <div className={reduceMotion ? 'reduce-motion app-canvas flex h-full flex-col bg-void' : 'app-canvas flex h-full flex-col bg-void'}>
      <Titlebar />
      <div className="flex min-h-0 flex-1">
        <NavRail />
        <div
          className={`app-sidebar-wrap shrink-0 overflow-hidden transition-[width,opacity] duration-300 ease-out ${
            sidebarCollapsed ? 'w-0 opacity-0' : 'w-[276px] opacity-100'
          }`}
        >
          <Sidebar />
        </div>
        <main className="flex min-w-0 flex-1 flex-col surface-main">
          <TopBar />
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            <div key={location.pathname} className="page-shell mx-auto w-full max-w-[1480px] animate-float-in px-5 pb-12 pt-5 xl:px-7">
              <PageErrorBoundary resetKey={`${location.pathname}${location.search}`}><Outlet /></PageErrorBoundary>
            </div>
          </div>
        </main>
      </div>
      <CommandPalette />
    </div>
  )
}
