import { useEffect, useReducer, useRef } from 'react'

import { StorageClasses } from '../../../data/uids'
import { logger } from '../../../utils/logger'
import { notifyVisualizationError } from '../services/derivedDataLoaders'
import type { DmvEventHandlers } from '../services/dmvEvents'
import type { ViewerSession, ViewerSessionRef } from '../services/viewerSession'
import { hasIccProfile } from '../utils/iccProfile'
import {
  INITIAL_OVERLAY_LOADING,
  type OverlayKind,
  type OverlayLoadingAction,
  type OverlayStatus,
  overlayLoadingReducer,
  overlayStatus,
} from '../utils/overlayLoading'
import { recordFrameStatistics } from '../utils/pixelStatistics'
import {
  INITIAL_VIEWPORT_LOADING,
  isViewportLoading,
  viewportLoadingReducer,
  viewportStatusLabel,
} from '../utils/viewportLoading'
import { useLatestRef } from './useLatestRef'

type LoadingEventHandlers = Required<
  Pick<
    DmvEventHandlers,
    | 'dicommicroscopyviewer_loading_started'
    | 'dicommicroscopyviewer_loading_ended'
    | 'dicommicroscopyviewer_loading_error'
    | 'dicommicroscopyviewer_frame_loading_started'
    | 'dicommicroscopyviewer_frame_loading_ended'
    | 'dicommicroscopyviewer_frame_loading_error'
  >
>

export interface ViewportLoadingApi {
  /** Data is being fetched; shows the busy cursor */
  isLoading: boolean
  /** The first image of the slide has not arrived yet */
  isWaitingForFirstImage: boolean
  /**
   * What the viewport status pill says while the slide is not settled: its
   * first image, or the ICC color profile that redraws it. None when settled
   */
  statusLabel: string | undefined
  /** The image is being drawn again after an ICC profile toggle */
  isUpdatingColors: boolean
  /** Segments, parametric maps or annotations shown are still loading */
  isLoadingOverlays: boolean
  /** What the overlay status pill says while they load; none otherwise */
  overlayStatus: OverlayStatus | undefined
  /**
   * Announce the redraw that follows an ICC profile toggle; `swap` settles
   * once DMV swapped its tile loaders
   */
  colorProfileToggled: (swap?: PromiseLike<unknown>) => void
  /** Back to waiting, for the new viewers of `session` */
  reset: (session: ViewerSession) => void
  dmvHandlers: LoadingEventHandlers
}

/**
 * After this long without the profile applied (a failed or empty fetch,
 * which DMV only logs), the status pill stops announcing it
 */
const COLOR_PROFILE_TIMEOUT_MS = 20_000

/**
 * Overlay loads that report no end for this long are dropped from the pill,
 * so a lost event cannot leave it up for good
 */
const OVERLAY_STALE_MS = 60_000

interface AnnotationLoad {
  key: string
  /** The OpenLayers vector source loading, when DMV's event names it */
  source: unknown
}

/**
 * The source of a DMV bulk annotation loading event, which passes on the
 * OpenLayers features load event; undefined when there is none
 */
function eventSource(event: unknown): unknown {
  const target = (event as { target?: unknown } | null)?.target
  return target ?? undefined
}

/** What a frame of this storage class draws over the slide, if anything */
function overlayKindOf(
  sopClassUID: string | undefined,
): OverlayKind | undefined {
  switch (sopClassUID) {
    case StorageClasses.SEGMENTATION:
    case StorageClasses.LABELMAP_SEGMENTATION:
      return 'segments'
    case StorageClasses.PARAMETRIC_MAP:
      return 'maps'
    default:
      return undefined
  }
}

/** SOP Instance UIDs of each session's volume images, built once per session */
const volumeInstanceUIDs = new WeakMap<ViewerSession, ReadonlySet<string>>()

/**
 * Whether a frame belongs to the slide in the main viewport. DMV publishes
 * on `document.body`, so study thumbnails and the label viewer send frame
 * events too; their small frames finish first and must neither end the
 * first-image wait nor set a channel's window statistics.
 */
function isVolumeFrame(
  session: ViewerSession,
  sopInstanceUID: string,
): boolean {
  let uids = volumeInstanceUIDs.get(session)
  if (uids === undefined) {
    uids = new Set(
      session.slide.volumeImages.map((image) => image.SOPInstanceUID),
    )
    volumeInstanceUIDs.set(session, uids)
  }
  return uids.has(sopInstanceUID)
}

/**
 * Loading state of the viewport from DMV loading events. Monochrome frames
 * also feed the per-channel pixel statistics used for default windows.
 */
export function useViewportLoading(
  sessionRef: ViewerSessionRef,
  /** Overlay kinds with something visible; the pill waits only for these */
  shownOverlayKinds: ReadonlySet<OverlayKind>,
): ViewportLoadingApi {
  /**
   * Bumped by each ICC toggle and each reset, so a swap that settles after a
   * newer toggle or another slide is ignored
   */
  const colorProfileToggleRef = useRef(0)
  const [loading, dispatch] = useReducer(
    viewportLoadingReducer,
    INITIAL_VIEWPORT_LOADING,
  )
  const [overlays, applyOverlays] = useReducer(
    overlayLoadingReducer,
    INITIAL_OVERLAY_LOADING,
  )
  /**
   * Overlay events waiting for the next animation frame. A LABELMAP loads
   * each frame once per segment, so events come by the hundred; applied one
   * by one, each would render the whole viewer.
   */
  const overlayQueueRef = useRef<OverlayLoadingAction[]>([])
  const overlayFrameRef = useRef<number | undefined>(undefined)
  const flushOverlays = (): void => {
    overlayFrameRef.current = undefined
    const actions = overlayQueueRef.current
    overlayQueueRef.current = []
    if (actions.length > 0) applyOverlays({ type: 'batch', actions })
  }
  const dispatchOverlays = (action: OverlayLoadingAction): void => {
    overlayQueueRef.current.push(action)
    if (overlayFrameRef.current === undefined) {
      overlayFrameRef.current = requestAnimationFrame(flushOverlays)
    }
  }
  /** Cancel the queued frame and drop its events */
  const clearOverlayQueue = (): void => {
    if (overlayFrameRef.current !== undefined) {
      cancelAnimationFrame(overlayFrameRef.current)
      overlayFrameRef.current = undefined
    }
    overlayQueueRef.current = []
  }
  const clearOverlayQueueRef = useLatestRef(clearOverlayQueue)
  /** A remount (StrictMode, Activity) must be able to schedule again */
  useEffect(
    () => () => {
      clearOverlayQueueRef.current()
    },
    [clearOverlayQueueRef],
  )
  /**
   * Bulk annotation loads in flight, oldest first, with the OpenLayers source
   * DMV's start and end events carry. An end settles its source's oldest
   * load, so one group's end never closes another's.
   */
  const annotationLoadsRef = useRef<AnnotationLoad[]>([])
  const annotationLoadCountRef = useRef(0)
  /**
   * Errors not yet matched to a load. DMV's error event names no source, and
   * a load that fails sends no end, so the failed ones are those left once
   * every other load has ended.
   */
  const unmatchedErrorsRef = useRef(0)
  /**
   * DMV reports each failed retrieval of a group (its coordinates and its
   * index list) as an error of its own, one after the other in the same
   * task. Errors before the next microtask count as one failed load: a
   * load counted twice would settle another group still loading.
   */
  const isErrorBurstRef = useRef(false)
  const settleKey = (load: AnnotationLoad): void => {
    dispatchOverlays({ type: 'settled', key: load.key })
  }
  /** Settle the remaining loads once they can only be the failed ones */
  const settleFailedAnnotationLoads = (): void => {
    const loads = annotationLoadsRef.current
    if (unmatchedErrorsRef.current === 0) return
    if (loads.length > unmatchedErrorsRef.current) return
    annotationLoadsRef.current = []
    unmatchedErrorsRef.current = 0
    loads.forEach(settleKey)
  }
  const settleAnnotationLoad = (source: unknown): void => {
    const loads = annotationLoadsRef.current
    const index = loads.findIndex((load) => load.source === source)
    if (index >= 0) settleKey(loads.splice(index, 1)[0])
    settleFailedAnnotationLoads()
  }
  const failAnnotationLoad = (): void => {
    if (annotationLoadsRef.current.length === 0) return
    if (isErrorBurstRef.current) return
    isErrorBurstRef.current = true
    queueMicrotask(() => {
      isErrorBurstRef.current = false
    })
    unmatchedErrorsRef.current += 1
    settleFailedAnnotationLoads()
  }
  /**
   * Forget every overlay load, queued events included, so none from before
   * lands after the reset: for a new slide, or loads that never ended
   */
  const resetOverlays = (): void => {
    annotationLoadsRef.current = []
    unmatchedErrorsRef.current = 0
    clearOverlayQueue()
    applyOverlays({ type: 'reset' })
  }
  const resetOverlaysRef = useLatestRef(resetOverlays)

  const dmvHandlers: LoadingEventHandlers = {
    dicommicroscopyviewer_loading_started: (event) => {
      dispatch({ type: 'loadingStarted' })
      /** DMV reports only bulk annotation loads this way */
      annotationLoadCountRef.current += 1
      const key = `annotations-${String(annotationLoadCountRef.current)}`
      annotationLoadsRef.current.push({ key, source: eventSource(event) })
      dispatchOverlays({ type: 'started', key, kind: 'annotations' })
    },
    dicommicroscopyviewer_loading_ended: (event) => {
      dispatch({ type: 'loadingEnded' })
      settleAnnotationLoad(eventSource(event))
    },
    dicommicroscopyviewer_loading_error: (error) => {
      failAnnotationLoad()
      const message = error?.message ?? 'Failed to load data'
      logger.error(message)
      dispatch({ type: 'loadingFailed' })
      notifyVisualizationError(message)
    },
    dicommicroscopyviewer_frame_loading_started: (frameInfo) => {
      const session = sessionRef.current
      if (session === undefined) return
      if (!isVolumeFrame(session, frameInfo.sopInstanceUID)) {
        const kind = overlayKindOf(frameInfo.sopClassUID)
        if (kind !== undefined) {
          dispatchOverlays({
            type: 'started',
            key: `${frameInfo.sopInstanceUID}-${frameInfo.frameNumber}`,
            kind,
          })
        }
        return
      }
      session.loadingFrames.add(
        `${frameInfo.sopInstanceUID}-${frameInfo.frameNumber}`,
      )
      dispatch({
        type: 'frameStarted',
        hasColorProfiles: session.volumeViewer.getICCProfiles().length > 0,
      })
    },
    dicommicroscopyviewer_frame_loading_ended: (frameInfo) => {
      const session = sessionRef.current
      if (session === undefined) return
      if (!isVolumeFrame(session, frameInfo.sopInstanceUID)) {
        dispatchOverlays({
          type: 'settled',
          key: `${frameInfo.sopInstanceUID}-${frameInfo.frameNumber}`,
        })
        return
      }
      session.loadingFrames.delete(
        `${frameInfo.sopInstanceUID}-${frameInfo.frameNumber}`,
      )
      dispatch({
        type: 'frameSettled',
        hasPendingFrames: session.loadingFrames.size > 0,
      })
      if (
        frameInfo.sopClassUID ===
          StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE &&
        session.slide.areVolumeImagesMonochrome
      ) {
        recordFrameStatistics(
          session.pixelStatistics,
          frameInfo.channelIdentifier,
          frameInfo.pixelArray,
        )
      }
    },
    dicommicroscopyviewer_frame_loading_error: () => {
      logger.error('Failed to load frame')
    },
  }

  /** Restarted by every overlay event; fires only when they stop coming */
  useEffect(() => {
    if (overlays.pending.size === 0) return undefined
    /** Drops queued events too: a hidden tab runs no animation frames */
    const timer = setTimeout(() => {
      resetOverlaysRef.current()
    }, OVERLAY_STALE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [overlays, resetOverlaysRef])

  const { colorProfile, isColorProfileToggle } = loading
  /** Busy cursor over the whole page while a toggle redraws the image */
  useEffect(() => {
    if (!isColorProfileToggle) return
    document.body.classList.add('cursor-progress')
    return () => {
      document.body.classList.remove('cursor-progress')
    }
  }, [isColorProfileToggle])
  /**
   * Loaded frames are decoded and color corrected before they are drawn, so
   * the announcement lasts until the map has rendered every tile in view
   */
  useEffect(() => {
    if (colorProfile !== 'drawing') return
    const map = sessionRef.current?.volumeViewer.getMap()
    if (map === undefined) {
      dispatch({ type: 'colorProfileDrawn' })
      return
    }
    const onRenderComplete = (): void => {
      dispatch({ type: 'colorProfileDrawn' })
    }
    map.on('rendercomplete', onRenderComplete)
    /**
     * Ask for a frame, so a map that already finished rendering before this
     * listener was attached still reports rendercomplete
     */
    map.render()
    return () => {
      map.un('rendercomplete', onRenderComplete)
    }
  }, [colorProfile, sessionRef])
  useEffect(() => {
    if (colorProfile === 'none') return
    const timer = setTimeout(() => {
      dispatch({ type: 'colorProfileTimedOut' })
    }, COLOR_PROFILE_TIMEOUT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [colorProfile])

  const shownOverlayStatus = overlayStatus(overlays, shownOverlayKinds)
  return {
    isLoading: loading.isLoading,
    isWaitingForFirstImage: isViewportLoading(loading.phase),
    statusLabel: viewportStatusLabel(loading),
    isUpdatingColors: isColorProfileToggle,
    isLoadingOverlays: shownOverlayStatus !== undefined,
    overlayStatus: shownOverlayStatus,
    colorProfileToggled: (swap) => {
      colorProfileToggleRef.current += 1
      const toggle = colorProfileToggleRef.current
      const isCurrent = (): boolean => toggle === colorProfileToggleRef.current
      dispatch({ type: 'colorProfileToggled', awaitsSwap: swap !== undefined })
      swap?.then(
        () => {
          if (isCurrent()) dispatch({ type: 'colorProfileSwapped' })
        },
        () => {
          if (isCurrent()) dispatch({ type: 'colorProfileTimedOut' })
        },
      )
    },
    reset: (session) => {
      colorProfileToggleRef.current += 1
      resetOverlays()
      const image = session.slide.volumeImages[0]
      dispatch({
        type: 'reset',
        /** New viewers start with ICC profiles enabled */
        expectsColorProfile:
          image !== undefined &&
          !session.slide.areVolumeImagesMonochrome &&
          hasIccProfile(image),
      })
    },
    dmvHandlers,
  }
}
