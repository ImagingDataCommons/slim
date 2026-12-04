import type DicomWebManager from '../../DicomWebManager'
import { createSlides, type Slide } from '../../data/slides'
import { StorageClasses } from '../../data/uids'
import { fetchImageMetadata } from '../fetchImageMetadata'

vi.mock('dicom-microscopy-viewer', () => ({
  metadata: {
    formatMetadata: (raw: unknown) => ({ dataset: raw }),
    VLWholeSlideMicroscopyImage: class {
      constructor({ metadata }: { metadata: { image: object } }) {
        Object.assign(this, metadata.image)
      }
    },
  },
}))
vi.mock('../../data/slides', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/slides')>()
  return { ...actual, createSlides: vi.fn(actual.createSlides) }
})

const STUDY_UID = '2.25.62992225306345560076014492175754966026'

/** Series metadata as retrieved: one VOLUME image of its own slide */
function seriesMetadata(
  seriesInstanceUID: string,
  containerIdentifier: string,
) {
  return [
    {
      '00080016': { Value: [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE] },
      image: {
        SeriesInstanceUID: seriesInstanceUID,
        ContainerIdentifier: containerIdentifier,
        FrameOfReferenceUID: `2.25.${seriesInstanceUID}`,
        ImageType: ['ORIGINAL', 'PRIMARY', 'VOLUME', 'NONE'],
        OpticalPathSequence: [{ OpticalPathIdentifier: '1' }],
        SamplesPerPixel: 3,
        PhotometricInterpretation: 'RGB',
      },
    },
  ]
}

const CONTAINERS: Record<string, string> = {
  '1.1': 'TCGA-55-8207-01A-01-TS1',
  '1.2': 'TCGA-55-8207-01Z-00-DX1',
  '1.3': 'TCGA-55-8207-01A-01-BS1',
}

/**
 * Load the study with retrievals that finish in `arrivalOrder`, and return
 * the slides and the series order `createSlides` was given.
 */
async function loadWithArrivalOrder(arrivalOrder: string[]): Promise<{
  slides: Slide[]
  seriesOrder: string[]
}> {
  const pending = new Map<string, () => void>()
  const client = {
    searchForSeries: vi.fn(async () =>
      Object.keys(CONTAINERS).map((uid) => ({ SeriesInstanceUID: uid })),
    ),
    retrieveSeriesMetadata: vi.fn(
      ({ seriesInstanceUID }: { seriesInstanceUID: string }) =>
        new Promise((resolve) => {
          pending.set(seriesInstanceUID, () =>
            resolve(
              seriesMetadata(seriesInstanceUID, CONTAINERS[seriesInstanceUID]),
            ),
          )
        }),
    ),
  } as unknown as DicomWebManager
  const onSuccess = vi.fn()
  const onError = vi.fn()
  vi.mocked(createSlides).mockClear()

  const done = fetchImageMetadata({
    clients: { [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]: client },
    studyInstanceUID: STUDY_UID,
    onSuccess,
    onError,
  })
  await vi.waitFor(() => {
    expect(pending.size).toBe(arrivalOrder.length)
  })
  for (const uid of arrivalOrder) {
    pending.get(uid)?.()
    /** Let the finished retrieval's continuation run before the next one */
    await Promise.resolve()
    await Promise.resolve()
  }
  await done

  expect(onError).not.toHaveBeenCalled()
  const images = vi.mocked(createSlides).mock.calls[0][0]
  return {
    slides: onSuccess.mock.calls[0][0] as Slide[],
    seriesOrder: images.map((series) => series[0].SeriesInstanceUID),
  }
}

describe('fetchImageMetadata', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [['1.1', '1.2', '1.3']],
    [['1.3', '1.2', '1.1']],
    [['1.2', '1.3', '1.1']],
  ])('keeps search order and slide order when retrievals finish in order %j', async (arrivalOrder) => {
    const { slides, seriesOrder } = await loadWithArrivalOrder(arrivalOrder)
    expect(seriesOrder).toEqual(['1.1', '1.2', '1.3'])
    expect(slides.map((slide) => slide.containerIdentifier)).toEqual([
      'TCGA-55-8207-01A-01-BS1',
      'TCGA-55-8207-01A-01-TS1',
      'TCGA-55-8207-01Z-00-DX1',
    ])
  })
})
