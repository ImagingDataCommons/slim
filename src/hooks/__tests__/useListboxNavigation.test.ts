import { act, renderHook } from '@testing-library/react'
import type * as React from 'react'

import { useListboxNavigation } from '../useListboxNavigation'

const key = (name: string): React.KeyboardEvent =>
  ({ key: name, preventDefault: vi.fn() }) as unknown as React.KeyboardEvent

describe('useListboxNavigation', () => {
  it('moves with the arrows, wraps around, and jumps with Home and End', () => {
    const { result } = renderHook(() =>
      useListboxNavigation(['a', 'b', 'c'], vi.fn()),
    )
    expect(result.current.active).toBe('a')
    act(() => result.current.handleKeyDown(key('ArrowUp')))
    expect(result.current.active).toBe('c')
    act(() => result.current.handleKeyDown(key('ArrowDown')))
    expect(result.current.active).toBe('a')
    act(() => result.current.handleKeyDown(key('End')))
    expect(result.current.active).toBe('c')
    act(() => result.current.handleKeyDown(key('Home')))
    expect(result.current.active).toBe('a')
  })

  it('chooses the active option with Enter', () => {
    const onChoose = vi.fn()
    const { result } = renderHook(() =>
      useListboxNavigation(['a', 'b'], onChoose),
    )
    act(() => result.current.setActiveIndex(1))
    const enter = key('Enter')
    act(() => result.current.handleKeyDown(enter))
    expect(onChoose).toHaveBeenCalledWith('b')
    expect(enter.preventDefault).toHaveBeenCalled()
  })

  it('keeps an option active when the matches narrow, and none when empty', () => {
    const onChoose = vi.fn()
    const { result, rerender } = renderHook(
      ({ matches }: { matches: string[] }) =>
        useListboxNavigation(matches, onChoose),
      { initialProps: { matches: ['a', 'b', 'c'] } },
    )
    act(() => result.current.setActiveIndex(2))
    rerender({ matches: ['a'] })
    expect(result.current.active).toBe('a')
    rerender({ matches: [] })
    expect(result.current.active).toBeUndefined()
    const enter = key('Enter')
    act(() => result.current.handleKeyDown(enter))
    expect(onChoose).not.toHaveBeenCalled()
    expect(enter.preventDefault).not.toHaveBeenCalled()
  })
})
