import type * as React from 'react'
import { useState } from 'react'

export interface ListboxNavigation<T> {
  /** The option the keyboard is on, if the list has any */
  active: T | undefined
  /** Move to the option at this position, e.g. under the pointer */
  setActiveIndex: (index: number) => void
  /**
   * Keys of the field that filters the list: the arrows move and wrap
   * around, Home and End go to either end, Enter chooses
   */
  handleKeyDown: (event: React.KeyboardEvent) => void
}

/**
 * Keyboard navigation of a filtered listbox, for a field that keeps focus
 * and points at the active option with aria-activedescendant. The position
 * is clamped to the matches, so a narrower filter keeps an option active.
 */
export function useListboxNavigation<T>(
  matches: readonly T[],
  onChoose: (option: T) => void,
): ListboxNavigation<T> {
  const [activeIndex, setActiveIndex] = useState(0)
  const current = Math.min(activeIndex, matches.length - 1)
  const active = current < 0 ? undefined : matches[current]

  const handleKeyDown = (event: React.KeyboardEvent): void => {
    if (matches.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current + 1) % matches.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current - 1 + matches.length) % matches.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(matches.length - 1)
    } else if (event.key === 'Enter' && active !== undefined) {
      event.preventDefault()
      onChoose(active)
    }
  }

  return { active, setActiveIndex, handleKeyDown }
}
