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
import {
  getMagnification,
  getMagnificationSource,
  getSlideDisplayId,
  getSlideDisplayIdSource,
  getSlideStainInfo,
  getSlideStainInfoSource,
} from '../utils/slideDisplay'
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

/**
 * Smallest side, in CSS pixels, the overview is drawn at. DMV's overview
 * view cannot zoom out past the image's longest side over 256 pixels, so in
 * a smaller box OpenLayers clamps the fit and crops the slide.
 */
const MIN_OVERVIEW_RENDER_SIDE_PX = 256

/** Device pixels per CSS pixel, at least 1 */
function pixelRatio(): number {
  return Math.max(1, window.devicePixelRatio || 1)
}

/**
 * Sizes `stage` to cover `container` at a scale where both sides are at
 * least {@link MIN_OVERVIEW_RENDER_SIDE_PX}, then shrinks it back with a
 * transform, so the whole slide fits the visible box
 */
function sizeOverviewStage(stage: HTMLElement, container: HTMLElement): void {
  const width = container.clientWidth
  const height = container.clientHeight
  const scale = Math.max(
    1,
    MIN_OVERVIEW_RENDER_SIDE_PX / Math.max(1, Math.min(width, height)),
  )
  stage.style.width = `${Math.ceil(width * scale)}px`
  stage.style.height = `${Math.ceil(height * scale)}px`
  stage.style.transform = `scale(${1 / scale})`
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
          sizeOverviewStage(stage, container)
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

/** Slide card with an overview thumbnail, stain and acquisition details. */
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
          <span
            className="truncate"
            title={
              slideIdSource === undefined
                ? slideId
                : `${slideIdSource}: ${slideId}`
            }
          >
            {slideId}
          </span>
          <ValidationWarning slide={slide} size={15} interactive={false} />
        </span>
        {(stainInfo !== '' || magnification !== '') && (
          <span className="flex min-w-0 items-center gap-1.5">
            {stainInfo !== '' && (
              <span
                className="min-w-0 truncate text-12 text-ink-secondary"
                title={
                  stainInfoSource === undefined
                    ? stainInfo
                    : `${stainInfoSource}: ${stainInfo}`
                }
              >
                {stainInfo}
              </span>
            )}
            {magnification !== '' && (
              <span
                className="flex-none rounded-sm bg-app px-[5px] py-0.5 font-mono text-[10.5px] font-medium text-ink-secondary"
                title={getMagnificationSource(slide)}
              >
                {magnification}
              </span>
            )}
          </span>
        )}
      </span>
    </button>
  )
}

export default memo(SlideItem)
