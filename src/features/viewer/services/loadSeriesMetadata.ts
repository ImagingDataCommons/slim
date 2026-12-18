/** skipcq: JS-C1003 */
import * as dmv from 'dicom-microscopy-viewer'
/** skipcq: JS-C1003 */
import type * as dwc from 'dicomweb-client'

import type DicomWebManager from '../../../DicomWebManager'
import { logger } from '../../../utils/logger'
import { notifyVisualizationError, toError } from './derivedDataContext'

/**
 * How long settled series wait for a slower one ahead of them in the order.
 * After that the slow one is added whenever it arrives, so one stuck
 * retrieval cannot keep the others off the slide.
 */
export const SERIES_ORDER_WAIT_MS = 10_000

/**
 * Series in the order their instances are added to the viewer: by Series
 * Number, series without one (or with a blank one) last, then by Series
 * Instance UID
 */
export function compareSeries(
  a: Pick<dmv.metadata.Series, 'SeriesNumber' | 'SeriesInstanceUID'>,
  b: Pick<dmv.metadata.Series, 'SeriesNumber' | 'SeriesInstanceUID'>,
): number {
  const numberOf = (series: typeof a): number => {
    const text = String(series.SeriesNumber ?? '').trim()
    const value = Number(text)
    return text === '' || Number.isNaN(value) ? Number.POSITIVE_INFINITY : value
  }
  const byNumber = numberOf(a) - numberOf(b)
  if (byNumber !== 0 && !Number.isNaN(byNumber)) return byNumber
  if (a.SeriesInstanceUID === b.SeriesInstanceUID) return 0
  return a.SeriesInstanceUID < b.SeriesInstanceUID ? -1 : 1
}

/**
 * Search the study's series of one modality and pass each series' metadata
 * to `onMetadata`, in the order of `compareSeries` whatever order the
 * retrievals finish in: the viewer stacks overlays in the order they are
 * added, so the stacking is the same on every load. A series is passed on
 * as soon as every series before it has been, and a failed one does not
 * hold back the rest. One still loading after `SERIES_ORDER_WAIT_MS` stops
 * holding back the ones behind it and is added when it arrives, so it
 * stacks above them: the viewer cannot insert a layer below others. Settles
 * once every series was handled, or once the viewer is gone.
 */
export async function loadSeriesMetadata({
  client,
  studyInstanceUID,
  modality,
  label,
  onMetadata,
  isCurrent = () => true,
}: {
  client: DicomWebManager
  studyInstanceUID: string
  modality: string
  /** Name of the instances in log and error messages */
  label: string
  onMetadata: (metadata: dwc.api.Metadata[]) => void
  /** False once the viewer that asked is gone; its errors are not shown */
  isCurrent?: () => boolean
}): Promise<void> {
  const notify = (message: string): void => {
    if (isCurrent()) notifyVisualizationError(message)
  }
  return await new Promise<void>((resolve, reject) => {
    logger.log(`search for ${label} instances`)
    client
      .searchForSeries({
        studyInstanceUID,
        queryParams: { Modality: modality },
      })
      .then((matchedSeries): void => {
        const seriesList = matchedSeries ?? []
        if (seriesList.length === 0) {
          resolve()
          return
        }
        const ordered = seriesList
          .map(
            (rawSeries) =>
              dmv.metadata.formatMetadata(rawSeries)
                .dataset as dmv.metadata.Series,
          )
          .sort(compareSeries)
        /** Retrieved metadata, or null for a failed retrieval, by position */
        const settled = new Map<number, dwc.api.Metadata[] | null>()
        /** Series given up waiting for; each is added when it arrives */
        const late = new Set<number>()
        let next = 0
        let handled = 0
        let waitTimer: ReturnType<typeof setTimeout> | undefined
        /** Position of the series `waitTimer` waits for */
        let waitingFor = -1
        /**
         * A failure while adding the retrieved metadata is not a retrieval
         * failure; report it as a display problem. Resolves only after
         * every series was handled, so the URL-targeted series is in the
         * viewer before derived data is shown.
         */
        const pass = (metadata: dwc.api.Metadata[] | null): void => {
          if (metadata != null) {
            try {
              onMetadata(metadata)
            } catch (error: unknown) {
              logger.error(error)
              notify(`${label} could not be displayed.`)
            }
          }
          handled += 1
          if (handled === ordered.length) {
            clearTimeout(waitTimer)
            resolve()
          }
        }
        /**
         * Pass on the settled series at the front of the order. While some
         * wait behind a series still loading, give that one
         * `SERIES_ORDER_WAIT_MS` before moving past it.
         */
        const release = (): void => {
          /** A viewer that is gone takes no more series and waits for none */
          if (!isCurrent()) {
            clearTimeout(waitTimer)
            waitTimer = undefined
            resolve()
            return
          }
          while (settled.has(next)) {
            const metadata = settled.get(next) ?? null
            settled.delete(next)
            next += 1
            pass(metadata)
          }
          if (settled.size === 0) {
            clearTimeout(waitTimer)
            waitTimer = undefined
            waitingFor = -1
            return
          }
          /** One deadline per series waited for, not renewed by later ones */
          if (waitTimer !== undefined && waitingFor === next) return
          clearTimeout(waitTimer)
          waitingFor = next
          waitTimer = setTimeout(() => {
            waitTimer = undefined
            waitingFor = -1
            late.add(next)
            next += 1
            release()
          }, SERIES_ORDER_WAIT_MS)
        }
        const settle = (
          index: number,
          metadata: dwc.api.Metadata[] | null,
        ): void => {
          if (!isCurrent()) {
            release()
            return
          }
          if (late.has(index)) {
            late.delete(index)
            pass(metadata)
            return
          }
          settled.set(index, metadata)
          release()
        }
        ordered.forEach((series, index) => {
          client
            .retrieveSeriesMetadata({
              studyInstanceUID,
              seriesInstanceUID: series.SeriesInstanceUID,
            })
            .then(
              (metadata): void => {
                settle(index, metadata)
              },
              (error: unknown): void => {
                logger.error(error)
                notify(`Retrieval of metadata of ${label} instances failed.`)
                settle(index, null)
              },
            )
        })
      })
      .catch((error: unknown) => {
        logger.error(error)
        notify(`Search for ${label} instances failed.`)
        reject(toError(error))
      })
  })
}
