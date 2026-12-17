import { act, renderHook } from '@testing-library/react'

import { useCopyToClipboard } from '../useCopyToClipboard'

function mockClipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
}

describe('useCopyToClipboard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('restarts the timeout on a second copy', async () => {
    mockClipboard(async () => undefined)
    const { result } = renderHook(() => useCopyToClipboard(1000))

    await act(async () => {
      await result.current.copy('first')
    })
    act(() => {
      vi.advanceTimersByTime(800)
    })
    await act(async () => {
      await result.current.copy('second')
    })
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(result.current.copied).toBe(true)
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current.copied).toBe(false)
  })

  it('reports failure when the clipboard rejects', async () => {
    mockClipboard(async () => {
      throw new Error('denied')
    })
    const { result } = renderHook(() => useCopyToClipboard())

    let succeeded = true
    await act(async () => {
      succeeded = await result.current.copy('text')
    })

    expect(succeeded).toBe(false)
    expect(result.current.copied).toBe(false)
  })

  it('reports failure without a clipboard (insecure context)', async () => {
    Reflect.deleteProperty(navigator, 'clipboard')
    const { result } = renderHook(() => useCopyToClipboard())

    let succeeded = true
    await act(async () => {
      succeeded = await result.current.copy('text')
    })

    expect(succeeded).toBe(false)
  })

  it('clears the pending timeout on unmount', async () => {
    mockClipboard(async () => undefined)
    const clearSpy = vi.spyOn(global, 'clearTimeout')
    const { result, unmount } = renderHook(() => useCopyToClipboard(1000))
    await act(async () => {
      await result.current.copy('text')
    })
    clearSpy.mockClear()

    unmount()

    expect(clearSpy).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    clearSpy.mockRestore()
  })
})
