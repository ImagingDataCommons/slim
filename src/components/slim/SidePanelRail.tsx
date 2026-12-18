import type * as React from 'react'

import { cn } from '../../lib/utils'

/** Rail width per side, matching the panel inside it */
const RAIL_WIDTH = {
  left: 'w-sidebar',
  right: 'w-sidebar-right',
} as const

export interface SidePanelRailProps {
  side: keyof typeof RAIL_WIDTH
  isOpen: boolean
  children: React.ReactNode
}

/**
 * Slides a side panel in and out by animating the width of the rail it sits
 * in, so the viewport beside it grows or shrinks smoothly instead of jumping.
 *
 * - The panel keeps its own fixed width, so its text never reflows while the
 *   rail moves; the rail clips it, anchored to the outer edge so the panel
 *   slides out toward its side of the screen.
 * - Closed, the rail is inert at once and turns invisible once the width
 *   transition ends, which takes it out of the tab order and the
 *   accessibility tree while keeping the panel mounted.
 * - With reduced motion the panel opens and closes at once.
 */
export function SidePanelRail({
  side,
  isOpen,
  children,
}: SidePanelRailProps): React.ReactElement {
  return (
    <div
      data-state={isOpen ? 'open' : 'closed'}
      inert={!isOpen}
      className={cn(
        'flex min-h-0 flex-none overflow-hidden',
        'transition-[width,visibility] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
        side === 'left' && 'justify-end',
        isOpen ? RAIL_WIDTH[side] : 'invisible w-0',
      )}
    >
      {children}
    </div>
  )
}
