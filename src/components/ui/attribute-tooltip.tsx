import type * as React from 'react'

import { cn } from '../../lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

/**
 * Opens sooner than the app's other tooltips: details are read one after
 * another, and a value cut short is read here
 */
export const ATTRIBUTE_TOOLTIP_DELAY_MS = 150

export interface AttributeTooltipProps {
  /**
   * Where the detail comes from, one line each, e.g. "Patient Name
   * (0010,0010)" from `describeAttribute`
   */
  attributes: readonly string[]
  /** The full value, under the attributes; left out when it is on show */
  value?: string
  /** The element hovered: one that takes a ref and pointer events */
  children: React.ReactElement
}

/**
 * Names the DICOM attributes a detail of a slide comes from, for the slide
 * cards and the label/value grids of the side panels. Without attributes or
 * a value there is nothing to tell, and `children` is left as it is.
 */
export function AttributeTooltip({
  attributes,
  value,
  children,
}: AttributeTooltipProps): React.ReactElement {
  if (attributes.length === 0 && value === undefined) return children
  const hasValue = value !== undefined
  return (
    <Tooltip delayDuration={ATTRIBUTE_TOOLTIP_DELAY_MS}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="flex max-w-[280px] flex-col gap-0.5 px-2.5 py-1.5"
      >
        {attributes.map((attribute) => (
          <span
            key={attribute}
            className={cn(
              'break-words',
              hasValue
                ? 'text-11 font-normal text-ink-muted'
                : 'text-12 leading-[1.4]',
            )}
          >
            {attribute}
          </span>
        ))}
        {hasValue && (
          <span className="break-words text-12 leading-[1.4]">{value}</span>
        )}
      </TooltipContent>
    </Tooltip>
  )
}
