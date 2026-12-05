/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'
import NotificationMiddleware, {
  NotificationMiddlewareContext,
} from '../services/NotificationMiddleware'
import { CustomError, errorTypes } from '../utils/CustomError'
import {
  isEmbeddedInParaffin,
  type SpecimenDescriptionLike,
} from '../utils/specimen'

enum ImageFlavors {
  VOLUME = 'VOLUME',
  LABEL = 'LABEL',
  OVERVIEW = 'OVERVIEW',
  THUMBNAIL = 'THUMBNAIL',
}

const hasImageFlavor = (
  image: dmv.metadata.VLWholeSlideMicroscopyImage,
  imageFlavor: ImageFlavors,
): boolean => {
  return image.ImageType[2] === imageFlavor
}

const areSameAcquisition = (
  image: dmv.metadata.VLWholeSlideMicroscopyImage,
  refImage: dmv.metadata.VLWholeSlideMicroscopyImage,
): boolean => {
  if (image.AcquisitionUID !== null && image.AcquisitionUID !== undefined) {
    return image.AcquisitionUID === refImage.AcquisitionUID
  }
  return false
}

interface SlideImageCollection {
  acquisitionUID?: string
  frameOfReferenceUID: string
  containerIdentifier: string
  volumeImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  labelImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  overviewImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  thumbnailImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  seriesDescription?: string
}

interface SlideOptions {
  images: dmv.metadata.VLWholeSlideMicroscopyImage[]
  description?: string
  seriesDescription?: string
}

/**
 * Slide - collection of images with the same Frame of Reference UID and
 * Container Identifier.
 */
class Slide {
  readonly description: string
  readonly seriesDescription: string
  readonly acquisitionUID: string | null | undefined
  readonly frameOfReferenceUID: string
  readonly containerIdentifier: string
  readonly seriesInstanceUIDs: string[]
  readonly opticalPathIdentifiers: string[]
  readonly pyramidUIDs: string[] = []
  readonly areVolumeImagesMonochrome: boolean
  readonly volumeImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  readonly labelImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  readonly overviewImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
  readonly thumbnailImages: dmv.metadata.VLWholeSlideMicroscopyImage[]

  /**
   * @param options
   * @param options.images - Metadata of images associated with the slide
   * @param options.description - Description of the slide
   */
  constructor(options: SlideOptions) {
    if (options.images.length === 0) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.ENCODINGANDDECODING,
          'Value of option "images" have been non-zero length.',
        ),
      )
    }

    const seriesInstanceUIDs = new Set([] as string[])
    const acquisitionUIDs = new Set([] as string[])
    const opticalPathIdentifiers = new Set([] as string[])
    const containerIdentifiers = new Set([] as string[])
    const frameOfReferenceUIDs = {
      VOLUME: new Set([] as string[]),
      LABEL: new Set([] as string[]),
      OVERVIEW: new Set([] as string[]),
    }
    const pyramidUIDs: {
      [key: string]: { [opticalPathIdentifier: string]: Set<string> }
    } = {
      VOLUME: {},
    }
    const volumeImages: dmv.metadata.VLWholeSlideMicroscopyImage[] = []
    const labelImages: dmv.metadata.VLWholeSlideMicroscopyImage[] = []
    const overviewImages: dmv.metadata.VLWholeSlideMicroscopyImage[] = []
    const thumbnailImages: dmv.metadata.VLWholeSlideMicroscopyImage[] = []
    options.images.forEach((image) => {
      containerIdentifiers.add(image.ContainerIdentifier)
      seriesInstanceUIDs.add(image.SeriesInstanceUID)
      image.OpticalPathSequence.forEach((item) => {
        opticalPathIdentifiers.add(item.OpticalPathIdentifier)
      })
      if (image.AcquisitionUID !== null && image.AcquisitionUID !== undefined) {
        acquisitionUIDs.add(image.AcquisitionUID)
      }
      if (
        hasImageFlavor(image, ImageFlavors.VOLUME) ||
        hasImageFlavor(image, ImageFlavors.THUMBNAIL)
      ) {
        if (hasImageFlavor(image, ImageFlavors.THUMBNAIL)) {
          thumbnailImages.push(image)
        }
        frameOfReferenceUIDs.VOLUME.add(image.FrameOfReferenceUID)
        if (image.PyramidUID !== null && image.PyramidUID !== undefined) {
          for (const identifier of Object.keys(opticalPathIdentifiers)) {
            pyramidUIDs.VOLUME[identifier].add(image.PyramidUID)
          }
        }
        volumeImages.push(image)
      } else if (hasImageFlavor(image, ImageFlavors.LABEL)) {
        frameOfReferenceUIDs.LABEL.add(image.FrameOfReferenceUID)
        labelImages.push(image)
      } else if (hasImageFlavor(image, ImageFlavors.OVERVIEW)) {
        frameOfReferenceUIDs.OVERVIEW.add(image.FrameOfReferenceUID)
        overviewImages.push(image)
      }
    })

    if (volumeImages.length === 0) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.ENCODINGANDDECODING,
          'At least one VOLUME image must be provided for a slide.',
        ),
      )
    } else {
      if (acquisitionUIDs.size > 1) {
        NotificationMiddleware.onError(
          NotificationMiddlewareContext.SLIM,
          new CustomError(
            errorTypes.ENCODINGANDDECODING,
            'All VOLUME images of a slide must have the same number of ' +
              'Samples per Pixel.',
          ),
        )
      }

      const samplesPerPixel = new Set([] as number[])
      volumeImages.forEach((image) => {
        samplesPerPixel.add(image.SamplesPerPixel)
      })
      if (samplesPerPixel.size > 1) {
        NotificationMiddleware.onError(
          NotificationMiddlewareContext.SLIM,
          new CustomError(
            errorTypes.ENCODINGANDDECODING,
            'All VOLUME images of a slide must have the same number of ' +
              'Samples per Pixel.',
          ),
        )
      }

      const isNotResampled = volumeImages.filter((image) => {
        return image.ImageType[3] !== 'RESAMPLED'
      })
      if (isNotResampled.length > opticalPathIdentifiers.size) {
        console.warn(
          'the set of VOLUME images of a slide must contain only a single ' +
            'image that has not been resampled per optical path',
        )
      }
    }

    this.volumeImages = volumeImages
    this.labelImages = labelImages
    this.overviewImages = overviewImages
    this.thumbnailImages = thumbnailImages

    this.seriesInstanceUIDs = [...seriesInstanceUIDs]
    this.opticalPathIdentifiers = [...opticalPathIdentifiers]

    if (containerIdentifiers.size !== 1) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.ENCODINGANDDECODING,
          'All images of a slide must have the same Container Identifier.',
        ),
      )
    }
    this.containerIdentifier = [...containerIdentifiers][0]

    if (frameOfReferenceUIDs.VOLUME.size !== 1) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.ENCODINGANDDECODING,
          'All VOLUME images of a slide must have ' +
            'the same Frame of Reference UID.',
        ),
      )
    }
    this.frameOfReferenceUID = [...frameOfReferenceUIDs.VOLUME][0]

    const requirePyramidUID = Object.keys(pyramidUIDs.VOLUME).length > 0
    const reportPyramidError = (message: string): void => {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(errorTypes.ENCODINGANDDECODING, message),
      )
    }
    this.opticalPathIdentifiers.forEach((identifier) => {
      const uids: Set<string> | undefined = pyramidUIDs.VOLUME[identifier]
      if (uids?.size === 1) {
        this.pyramidUIDs.push([...uids][0])
      } else if (uids !== undefined && uids.size > 1) {
        reportPyramidError(
          `All VOLUME images for optical path "${identifier}" ` +
            'must be part of the same multi-resolution pyramid.',
        )
      } else if (requirePyramidUID) {
        reportPyramidError(
          `The VOLUME images for optical path "${identifier}" ` +
            'lack the Pyramid UID, while the images for other optical paths ' +
            'contain it.',
        )
      }
    })

    if (acquisitionUIDs.size > 1) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.ENCODINGANDDECODING,
          'All VOLUME images of a slide must be part of the same  ' +
            'acquisition and have the same Acquisition UID.',
        ),
      )
    } else if (acquisitionUIDs.size === 1) {
      this.acquisitionUID = [...acquisitionUIDs][0]
    } else {
      this.acquisitionUID = null
    }

    this.areVolumeImagesMonochrome =
      this.volumeImages[0].SamplesPerPixel === 1 &&
      this.volumeImages[0].PhotometricInterpretation === 'MONOCHROME2'

    this.description =
      options.description !== undefined ? options.description : ''
    this.seriesDescription =
      options.seriesDescription !== undefined ? options.seriesDescription : ''
  }
}

/**
 * Create slides.
 *
 * @param imagesPerSeries - Image instances grouped per series
 * @param referenceSeriesInstanceUID - Unique identifier of the series that serves as a reference for the slide
 * @returns Slides
 */
const createSlides = (
  images: dmv.metadata.VLWholeSlideMicroscopyImage[][],
): Slide[] => {
  const slideMetadata: SlideImageCollection[] = []
  images.forEach((series) => {
    if (series.length > 0) {
      const volumeImages = series.filter(
        (image) =>
          hasImageFlavor(image, ImageFlavors.VOLUME) ||
          hasImageFlavor(image, ImageFlavors.THUMBNAIL),
      )
      const thumbnailImages = series.filter((image) =>
        hasImageFlavor(image, ImageFlavors.THUMBNAIL),
      )
      if (volumeImages.length > 0) {
        const refImage = volumeImages[0]
        const filteredVolumeImages = volumeImages.filter((image) => {
          return refImage.SamplesPerPixel === image.SamplesPerPixel
        })
        const slideMetadataIndex = slideMetadata.findIndex((slide) => {
          return _doesImageBelongToSlide(slide, refImage)
        })

        const labelImages = series.filter((image) => {
          return hasImageFlavor(image, ImageFlavors.LABEL)
        })
        let filteredLabelImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
        if (labelImages.length > 1) {
          filteredLabelImages = labelImages.filter((image) => {
            return areSameAcquisition(image, refImage)
          })
        } else {
          filteredLabelImages = labelImages
        }
        const overviewImages = series.filter((image) => {
          return hasImageFlavor(image, ImageFlavors.OVERVIEW)
        })
        let filteredOverviewImages: dmv.metadata.VLWholeSlideMicroscopyImage[]
        if (overviewImages.length > 1) {
          filteredOverviewImages = overviewImages.filter((image) => {
            return areSameAcquisition(image, refImage)
          })
        } else {
          filteredOverviewImages = overviewImages
        }

        if (slideMetadataIndex === -1) {
          const seriesDescription =
            refImage.SeriesDescription !== undefined &&
            refImage.SeriesDescription !== ''
              ? refImage.SeriesDescription
              : ''
          const slideMetadataItem: SlideImageCollection = {
            acquisitionUID: refImage.AcquisitionUID,
            frameOfReferenceUID: refImage.FrameOfReferenceUID,
            containerIdentifier: refImage.ContainerIdentifier,
            volumeImages: filteredVolumeImages,
            labelImages: filteredLabelImages,
            overviewImages: filteredOverviewImages,
            thumbnailImages,
            seriesDescription,
          }
          slideMetadata.push(slideMetadataItem)
        } else {
          const slideMetadataItem = slideMetadata[slideMetadataIndex]
          slideMetadataItem.volumeImages.push(...filteredVolumeImages)
          slideMetadataItem.labelImages.push(...filteredLabelImages)
          slideMetadataItem.overviewImages.push(...filteredOverviewImages)
          slideMetadataItem.thumbnailImages.push(...thumbnailImages)
        }
      }
    }
  })

  let slides: Slide[] = slideMetadata.map((item) => {
    return new Slide({
      images: [
        ...item.volumeImages,
        ...item.labelImages,
        ...item.overviewImages,
      ],
      seriesDescription: item.seriesDescription,
    })
  })
  slides = slides
    .map(slideSortKey)
    .sort(compareSlideSortKeys)
    .map((key) => key.slide)

  return slides
}

/** Container Identifiers as text, with digit runs compared as numbers */
const IDENTIFIER_COLLATOR = new Intl.Collator('en', { numeric: true })

/** What slides are ordered by, read once per slide before sorting */
interface SlideSortKey {
  slide: Slide
  /** 0 for a paraffin-embedded (FFPE) specimen, 1 for any other */
  embeddingRank: number
  /** Trimmed Container Identifier, '' when there is none */
  identifier: string
  /** Lowest Series Instance UID of the slide */
  seriesInstanceUID: string
}

function slideSortKey(slide: Slide): SlideSortKey {
  const specimenDescriptions = slide.volumeImages[0]
    ?.SpecimenDescriptionSequence as SpecimenDescriptionLike[] | undefined
  return {
    slide,
    embeddingRank: isEmbeddedInParaffin(specimenDescriptions) ? 0 : 1,
    identifier: String(slide.containerIdentifier ?? '').trim(),
    seriesInstanceUID: slide.seriesInstanceUIDs.reduce(
      (lowest, uid) => (uid < lowest ? uid : lowest),
      slide.seriesInstanceUIDs[0] ?? '',
    ),
  }
}

/**
 * Order slides so the first one, which the viewer opens, is the one most
 * likely read for diagnosis, and the rest follow the slide labels:
 *
 * 1. Slides whose specimen was embedded in paraffin (FFPE) come before the
 *    others, such as frozen sections. A study may hold both, e.g. a TCGA
 *    case's diagnostic slide "TCGA-55-8207-01Z-00-DX1" and its frozen
 *    section "TCGA-55-8207-01A-01-TS1".
 * 2. Then by Container Identifier, as text with digit runs compared as
 *    numbers ("9" before "10", "S2" before "S10", "A2" before "A10").
 *    Slides without an identifier come last. A single collation for every
 *    pair keeps the order consistent; mixing it with Number() would not
 *    ("1.10", "1.5" and "1.5a" would each sort before the next).
 * 3. Ties are broken by the lowest Series Instance UID of each slide, so the
 *    order does not depend on the order the series were retrieved in.
 */
function compareSlideSortKeys(a: SlideSortKey, b: SlideSortKey): number {
  const byEmbedding = a.embeddingRank - b.embeddingRank
  if (byEmbedding !== 0) return byEmbedding
  if (a.identifier === '' && b.identifier !== '') return 1
  if (a.identifier !== '' && b.identifier === '') return -1
  const byIdentifier = IDENTIFIER_COLLATOR.compare(a.identifier, b.identifier)
  if (byIdentifier !== 0) return byIdentifier
  if (a.seriesInstanceUID === b.seriesInstanceUID) return 0
  return a.seriesInstanceUID < b.seriesInstanceUID ? -1 : 1
}

/**
 * Check if instance belongs to the slide.
 *
 * Compares values of Frame of Reference UID and Container Identifier attributes.
 *
 * @param slide - Slide metadata object
 * @param image - Metadata of VOLUME, LABEL or OVERVIEW image instance
 */
function _doesImageBelongToSlide(
  slide: SlideImageCollection,
  image: dmv.metadata.VLWholeSlideMicroscopyImage,
): boolean {
  if (
    slide.frameOfReferenceUID === image.FrameOfReferenceUID &&
    slide.containerIdentifier === image.ContainerIdentifier &&
    slide.acquisitionUID === image.AcquisitionUID
  ) {
    return true
  }
  return false
}

export { createSlides, Slide }
