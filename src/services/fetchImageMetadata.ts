/** skipcq: JS-C1003 */
import * as dmv from 'dicom-microscopy-viewer'

import type DicomWebManager from '../DicomWebManager'
import { createSlides, type Slide } from '../data/slides'
import { StorageClasses } from '../data/uids'
import { compareSeries } from '../features/viewer/services/loadSeriesMetadata'
import { CustomError, errorTypes } from '../utils/CustomError'
import NotificationMiddleware, {
  NotificationMiddlewareContext,
} from './NotificationMiddleware'

interface FetchImageMetadataParams {
  clients: { [key: string]: DicomWebManager }
  studyInstanceUID: string
  onSuccess: (slides: Slide[]) => void
  onError: (error: Error) => void
}

export const fetchImageMetadata = async ({
  clients,
  studyInstanceUID,
  onSuccess,
  onError,
}: FetchImageMetadataParams): Promise<void> => {
  try {
    console.info(`search for series of study "${studyInstanceUID}"...`)

    const client = clients[StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]
    const matchedSeries = await client.searchForSeries({
      queryParams: {
        Modality: 'SM',
        StudyInstanceUID: studyInstanceUID,
      },
    })

    /**
     * Neither the search nor the retrievals answer in a fixed order, so the
     * series are put in series order (Series Number, then Series Instance
     * UID) and each one's images are kept at its position. Which series a
     * slide's first image comes from, and so the slides and the default
     * slide, are then the same on every load.
     */
    const seriesInOrder = matchedSeries
      .map((s) => dmv.metadata.formatMetadata(s).dataset as dmv.metadata.Series)
      .sort(compareSeries)
    const imagesPerSeries = await Promise.all(
      seriesInOrder.map(async (loadingSeries) => {
        console.info(
          `retrieve metadata of series "${loadingSeries.SeriesInstanceUID}"`,
        )
        const retrievedMetadata = await client.retrieveSeriesMetadata({
          studyInstanceUID,
          seriesInstanceUID: loadingSeries.SeriesInstanceUID,
        })

        const seriesImages: dmv.metadata.VLWholeSlideMicroscopyImage[] = []
        retrievedMetadata.forEach((item) => {
          if (
            item['00080016']?.Value?.[0] ===
            StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE
          ) {
            const image = new dmv.metadata.VLWholeSlideMicroscopyImage({
              metadata: item,
            })
            seriesImages.push(image)
          }
        })
        return seriesImages
      }),
    )
    const images = imagesPerSeries.filter(
      (seriesImages) => seriesImages.length > 0,
    )
    const newSlides = createSlides(images)
    onSuccess(newSlides)
  } catch (err) {
    console.error(err)
    const customError = new CustomError(
      errorTypes.ENCODINGANDDECODING,
      'Image metadata could not be retrieved or decoded.',
    )
    onError(customError)
    NotificationMiddleware.onError(
      NotificationMiddlewareContext.SLIM,
      customError,
    )
  }
}
