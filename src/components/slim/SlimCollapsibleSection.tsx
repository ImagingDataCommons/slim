import type * as React from 'react'
import { useState } from 'react'
import { cn } from '../../lib/utils'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../ui/collapsible'
import { Icon } from '../ui/icon'
import { CountBadge } from './CountBadge'
import { PanelDivider } from './PanelDivider'

export { CountBadge } from './CountBadge'
export { PanelDivider } from './PanelDivider'

export interface SlimCollapsibleSectionProps {
  title: string
  /** Count badge shown at the right of the header */
  count?: number
  countTone?: 'neutral' | 'primary'
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
  /**
   * Content padding: `default` is 2px 16px 14px, `indent` aligns content with
   * the title text (38px left), `none` leaves layout to the children.
   */
  padding?: 'default' | 'indent' | 'none'
  contentClassName?: string
  /** Render the section divider below the section */
  divider?: boolean
  /** Keep content in the DOM while collapsed (for imperatively rendered viewers) */
  keepMounted?: boolean
  className?: string
}

const CONTENT_PADDING = {
  default: 'px-4 pb-3.5 pt-0.5',
  indent: 'pb-3.5 pl-[38px] pr-4 pt-0.5',
  none: '',
}

/**
 * Content slides open and shut: Radix measures it into
 * `--radix-collapsible-content-height` and keeps it mounted until the
 * closing animation ends.
 */
const CONTENT_MOTION =
  'overflow-hidden data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up motion-reduce:animate-none'

/**
 * Content that stays mounted (the slide label viewer) has no unmount to
 * wait for, so it eases its grid row between nothing and its full height.
 */
const KEPT_CONTENT_MOTION =
  'transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none data-[state=closed]:grid-rows-[0fr] data-[state=open]:grid-rows-[1fr]'

/** Collapsible side-panel section with the v2 uppercase header. */
export function SlimCollapsibleSection({
  title,
  count,
  countTone = 'neutral',
  defaultOpen = true,
  onOpenChange,
  children,
  padding = 'default',
  contentClassName,
  divider = true,
  keepMounted = false,
  className,
}: SlimCollapsibleSectionProps): React.ReactElement {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const handleOpenChange = (next: boolean): void => {
    setIsOpen(next)
    onOpenChange?.(next)
  }

  return (
    <>
      <Collapsible
        open={isOpen}
        onOpenChange={handleOpenChange}
        className={className}
      >
        <CollapsibleTrigger className="flex w-full items-center gap-1.5 px-3.5 pb-2 pt-3 text-left text-11 font-semibold uppercase leading-none tracking-[0.06em] text-ink-secondary">
          <Icon
            name="chevron_right"
            size={18}
            className={cn(
              'text-ink-faint transition-transform duration-200 motion-reduce:transition-none',
              isOpen && 'rotate-90',
            )}
          />
          <span className="min-w-0 truncate">{title}</span>
          {count !== undefined && (
            <CountBadge count={count} tone={countTone} className="ml-auto" />
          )}
        </CollapsibleTrigger>
        {keepMounted ? (
          <CollapsibleContent
            forceMount
            inert={!isOpen}
            className={cn('grid', KEPT_CONTENT_MOTION)}
          >
            <div className="min-h-0 overflow-hidden">
              <div className={cn(CONTENT_PADDING[padding], contentClassName)}>
                {children}
              </div>
            </div>
          </CollapsibleContent>
        ) : (
          <CollapsibleContent className={CONTENT_MOTION}>
            <div className={cn(CONTENT_PADDING[padding], contentClassName)}>
              {children}
            </div>
          </CollapsibleContent>
        )}
      </Collapsible>
      {divider && <PanelDivider />}
    </>
  )
}
