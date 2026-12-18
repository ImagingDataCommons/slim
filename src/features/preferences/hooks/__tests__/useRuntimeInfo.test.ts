import { renderHook } from '@testing-library/react'

import { useRuntimeInfo } from '../useRuntimeInfo'

describe('useRuntimeInfo', () => {
  it('reads the environment once per mount', () => {
    const { result, rerender } = renderHook(() => useRuntimeInfo())
    const first = result.current
    expect(first.configName).toBe(import.meta.env.REACT_APP_CONFIG ?? 'local')
    expect(first.userAgent).toBe(navigator.userAgent)
    rerender()
    expect(result.current).toBe(first)
  })
})
