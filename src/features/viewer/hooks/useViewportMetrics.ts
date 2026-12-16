import type OlMap from 'ol/Map'
import { useEffect, useState } from 'react'

import { type DmvEventPayload, subscribeDmvEvents } from '../services/dmvEvents'
import { micronsPerScreenPixel } from '../utils/scaleBar'

type PointerMovePayload = DmvEventPayload<'dicommicroscopyviewer_pointer_move'>

export interface ViewportMetrics {
  micronsPerPixel: number | undefined
  /** Pointer position in slide coordinates (mm) */
  cursor: [number, number] | undefined
}

function readMicronsPerPixel(map: OlMap): number | undefined {
  const view = map.getView()
  const projection = view.getProjection()
  return micronsPerScreenPixel({
    resolution: view.getResolution(),
    center: view.getCenter(),
    metersPerUnit: projection.getMetersPerUnit(),
    pointResolution: projection.getPointResolutionFunc(),
  })
}

/**
 * Resolution and cursor position for the scale card. DMV reports the cursor
 * in slide coordinates; updates are coalesced to one per animation frame.
 * Remount the caller when DMV rebuilds the viewer, since `getMap` is read
 * once.
 */
export function useViewportMetrics(
  getMap: () => OlMap | undefined,
): ViewportMetrics {
  const [micronsPerPixel, setMicronsPerPixel] = useState<number | undefined>()
  const [cursor, setCursor] = useState<[number, number] | undefined>()

  useEffect(() => {
    const map = getMap()
    if (map === undefined) return
    let latestPosition: [number, number] | undefined
    let frameId: number | undefined

    const flushCursor = (): void => {
      frameId = undefined
      setCursor(latestPosition)
    }
    const cancelPendingCursor = (): void => {
      if (frameId !== undefined) cancelAnimationFrame(frameId)
      frameId = undefined
    }
    const updateResolution = (): void => {
      setMicronsPerPixel(readMicronsPerPixel(map))
    }
    const updateCursor = ({ coordinates }: PointerMovePayload): void => {
      latestPosition = coordinates
      if (frameId === undefined) frameId = requestAnimationFrame(flushCursor)
    }
    const clearCursor = (): void => {
      cancelPendingCursor()
      latestPosition = undefined
      setCursor(undefined)
    }
    const viewport = map.getViewport()
    updateResolution()
    map.on('moveend', updateResolution)
    const unsubscribe = subscribeDmvEvents(document.body, {
      dicommicroscopyviewer_pointer_move: updateCursor,
    })
    viewport.addEventListener('pointerleave', clearCursor)
    return () => {
      cancelPendingCursor()
      map.un('moveend', updateResolution)
      unsubscribe()
      viewport.removeEventListener('pointerleave', clearCursor)
    }
  }, [getMap])

  return { micronsPerPixel, cursor }
}
