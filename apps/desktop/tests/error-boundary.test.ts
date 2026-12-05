// @vitest-environment jsdom
import { createElement } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageErrorBoundary } from '../src/renderer/src/components/system/PageErrorBoundary.tsx'

function ThrowingPage(): never {
  throw new Error('page exploded')
}

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

describe('route error boundary', () => {
  it('keeps surrounding navigation rendered when a page throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(createElement('div', null,
        createElement('nav', null, 'SHELL NAV'),
        createElement(PageErrorBoundary, { resetKey: '/broken' }, createElement(ThrowingPage)),
      ))
    })
    expect(container.textContent).toContain('SHELL NAV')
    expect(container.textContent).toContain('This page hit a snag.')
    await act(async () => root.unmount())
  })
})
