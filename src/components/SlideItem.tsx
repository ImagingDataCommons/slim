/** skipcq: JS-C1003 */
import * as dmv from 'dicom-microscopy-viewer'
import type React from 'react'
import { memo, useEffect, useRef } from 'react'

import type DicomWebManager from '../DicomWebManager'
import type { Slide } from '../data/slides'
import { StorageClasses } from '../data/uids'
import { cn } from '../lib/utils'
import NotificationMiddleware, {
  NotificationMiddlewareContext,
} from '../services/NotificationMiddleware'
import type { CustomError } from '../utils/CustomError'
import {
  computeOverviewPreviewResizeFactor,
  SLIDE_PREVIEW_HEIGHT_PX,
} from '../utils/computeOverviewPreviewResizeFactor'
import { logger } from '../utils/logger'
import { sizeOverviewStage } from '../utils/overviewStage'
import {
  getMagnification,
  getMagnificationSource,
  getSlideDisplayId,
  getSlideDisplayIdSource,
  getSlideStainInfo,
  getSlideStainInfoSource,
} from '../utils/slideDisplay'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'
import ValidationWarning from './ValidationWarning'

export interface SlideItemProps {
  clients: { [key: string]: DicomWebManager }
  slide: Slide
  isSelected?: boolean
  onSelect: ({ seriesInstanceUID }: { seriesInstanceUID: string }) => void
}

/** Runs `step`, handing anything it throws to `recover` */
function runOrRecover(
  step: () => void,
  recover: (error: unknown) => void,
): void {
  try {
    step()
  } catch (error: unknown) {
    recover(error)
  }
}

/** Device pixels per CSS pixel, at least 1 */
function pixelRatio(): number {
  return Math.max(1, window.devicePixelRatio || 1)
}

/**
 * Renders a DMV overview of `metadata` into the returned ref once the
 * container has a size. The thumbnail lives in a panel that may be
 * `display: none` at mount, so mounting waits for the ResizeObserver.
 */
function useOverviewViewer(
  client: DicomWebManager | undefined,
  metadata: dmv.metadata.VLWholeSlideMicroscopyImage | undefined,
): React.RefObject<HTMLSpanElement | null> {
  const containerRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (container === null || metadata === undefined || client === undefined) {
      return
    }

    let viewer: dmv.viewer.OverviewImageViewer | undefined
    let stage: HTMLDivElement | undefined
    let resizeFrame: number | undefined
    let observer: ResizeObserver | undefined

    const disposeViewer = (): void => {
      runOrRecover(
        () => viewer?.cleanup(),
        (error) => {
          logger.error('overview thumbnail could not be cleaned up', error)
        },
      )
      viewer = undefined
    }

    /**
     * A slide whose overview cannot be shown keeps an empty thumbnail
     * instead of throwing, and retrying, on every resize
     */
    const giveUp = (error: unknown): void => {
      logger.error('overview thumbnail could not be shown', error)
      observer?.disconnect()
      disposeViewer()
      container.innerHTML = ''
    }

    const mount = (): void => {
      container.innerHTML = ''
      stage = document.createElement('div')
      stage.style.position = 'absolute'
      stage.style.top = '0'
      stage.style.left = '0'
      stage.style.transformOrigin = '0 0'
      sizeOverviewStage(stage, container)
      container.appendChild(stage)
      viewer = new dmv.viewer.OverviewImageViewer({
        client,
        disableInteractions: true,
        metadata,
        /**
         * Sized for the visible box at the screen's pixel density, not the
         * enlarged stage: the fit depends only on the image's aspect ratio
         */
        resizeFactor: computeOverviewPreviewResizeFactor(
          metadata,
          Math.round(container.clientWidth * pixelRatio()),
          Math.round(container.clientHeight * pixelRatio()),
        ),
        errorInterceptor: (error: CustomError) => {
          NotificationMiddleware.onError(
            NotificationMiddlewareContext.DMV,
            error,
          )
        },
      })
      viewer.render({ container: stage })
      resizeFrame = requestAnimationFrame(() => {
        runOrRecover(() => viewer?.resize(), giveUp)
      })
    }

    observer = new ResizeObserver(() => {
      runOrRecover(() => {
        if (viewer !== undefined && stage !== undefined) {
          /** Render again so the slide is refitted to the new size */
          if (!sizeOverviewStage(stage, container)) return
          viewer.resize()
          viewer.render({ container: stage })
        } else if (container.clientWidth > 0 && container.clientHeight > 0) {
          mount()
        }
      }, giveUp)
    })
    observer.observe(container)

    return () => {
      observer?.disconnect()
      if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame)
      disposeViewer()
    }
  }, [client, metadata])

  return containerRef
}

/**
 * Opens sooner than the app's other tooltips: the cards are scanned one
 * after another, and a value cut short is read here
 */
const DETAIL_TOOLTIP_DELAY_MS = 150

/**
 * A detail of the slide with a tooltip naming the DICOM attribute it came
 * from, above the full value
 */
function SlideDetail({
  value,
  source,
  className,
  children,
}: {
  value: string
  /** DICOM attribute the value came from, if known */
  source: string | undefined
  className: string
  children: React.ReactNode
}): React.ReactElement {
  return (
    <Tooltip delayDuration={DETAIL_TOOLTIP_DELAY_MS}>
      <TooltipTrigger asChild>
        <span className={className}>{children}</span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="flex max-w-[280px] flex-col gap-0.5 px-2.5 py-1.5"
      >
        {source !== undefined && (
          <span className="text-11 font-normal text-ink-muted">{source}</span>
        )}
        <span className="break-words text-12 leading-[1.4]">{value}</span>
      </TooltipContent>
    </Tooltip>
  )
}

/** Slide card with an overview thumbnail, stain and magnification. */
function SlideItem({
  clients,
  slide,
  isSelected = false,
  onSelect,
}: SlideItemProps): React.ReactElement {
  const previewImages =
    slide.overviewImages.length > 0
      ? slide.overviewImages
      : slide.thumbnailImages
  const thumbnailRef = useOverviewViewer(
    clients[StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE],
    previewImages[0],
  )
  const stainInfo = getSlideStainInfo(slide)
  const magnification = getMagnification(slide)
  const slideId = getSlideDisplayId(slide)
  const slideIdSource = getSlideDisplayIdSource(slide)
  const stainInfoSource = getSlideStainInfoSource(slide)
  const hasPreview = previewImages.length > 0

  return (
    <button
      type="button"
      onClick={() =>
        onSelect({ seriesInstanceUID: slide.seriesInstanceUIDs[0] })
      }
      aria-pressed={isSelected}
      className={cn(
        'flex w-full flex-col gap-2 rounded-card border p-2 text-left transition-colors hover:border-line-hover',
        isSelected
          ? 'border-primary bg-selected shadow-selected-ring'
          : 'border-line bg-panel',
      )}
    >
      {/**
       * The preview spans the card so wide slides fit whole instead of
       * being cropped to a square; the details sit underneath
       */}
      <span
        className="flex w-full flex-none items-center justify-center overflow-hidden rounded-md border border-line bg-viewport"
        style={{ height: SLIDE_PREVIEW_HEIGHT_PX }}
      >
        {hasPreview ? (
          <span
            ref={thumbnailRef}
            className="pointer-events-none relative block h-full w-full overflow-hidden"
          />
        ) : (
          <span className="font-mono text-[10.5px] font-medium text-ink-faint">
            SM
          </span>
        )}
      </span>

      <span className="flex min-w-0 flex-col gap-[3px] px-0.5">
        <span className="flex items-center gap-1.5 text-13 font-semibold text-ink">
          <SlideDetail
            value={slideId}
            source={slideIdSource}
            className="truncate"
          >
            {slideId}
          </SlideDetail>
          <ValidationWarning slide={slide} size={15} interactive={false} />
        </span>
        {(stainInfo !== '' || magnification !== '') && (
          /**
           * The stain takes the room left and is cut short with an ellipsis;
           * the magnification keeps the right edge
           */
          <span className="flex min-w-0 items-center gap-1.5">
            {stainInfo !== '' && (
              <SlideDetail
                value={stainInfo}
                source={stainInfoSource}
                className="min-w-0 flex-1 truncate text-12 text-ink-secondary"
              >
                {stainInfo}
              </SlideDetail>
            )}
            {magnification !== '' && (
              <SlideDetail
                value={magnification}
                source={getMagnificationSource(slide)}
                className="ml-auto flex-none rounded-sm bg-app px-[5px] py-0.5 font-mono text-[10.5px] font-medium text-ink-secondary"
              >
                {magnification}
              </SlideDetail>
            )}
          </span>
        )}
      </span>
    </button>
  )
}

export default memo(SlideItem)
