import type DicomWebManager from '../../DicomWebManager'
import { createSlides, type Slide } from '../../data/slides'
import { StorageClasses } from '../../data/uids'
import { fetchImageMetadata } from '../fetchImageMetadata'

/** Series Instance UIDs in the order their images were built */
const built: string[] = []

vi.mock('dicom-microscopy-viewer', () => ({
  metadata: {
    formatMetadata: (raw: unknown) => ({ dataset: raw }),
    /** Called with `new`: the image is the series' image attributes */
    VLWholeSlideMicroscopyImage: vi.fn(function (
      this: Record<string, unknown>,
      { metadata }: { metadata: { image: { SeriesInstanceUID: string } } },
    ) {
      Object.assign(this, metadata.image)
      built.push(metadata.image.SeriesInstanceUID)
    }),
  },
}))
vi.mock('../../data/slides', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/slides')>()
  return { ...actual, createSlides: vi.fn(actual.createSlides) }
})

const STUDY_UID = '2.25.62992225306345560076014492175754966026'

interface TestSeries {
  SeriesInstanceUID: string
  SeriesNumber?: number
  /** Slide the series belongs to */
  container: string
}

/** Series metadata as retrieved: one VOLUME image of the series' slide */
function seriesMetadata(series: TestSeries) {
  return [
    {
      '00080016': { Value: [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE] },
      image: {
        SeriesInstanceUID: series.SeriesInstanceUID,
        ContainerIdentifier: series.container,
        FrameOfReferenceUID: `2.25.${series.container}`,
        ImageType: ['ORIGINAL', 'PRIMARY', 'VOLUME', 'NONE'],
        OpticalPathSequence: [{ OpticalPathIdentifier: '1' }],
        SamplesPerPixel: 3,
        PhotometricInterpretation: 'RGB',
      },
    },
  ]
}

/** One series per slide */
const TCGA_SERIES: TestSeries[] = [
  { SeriesInstanceUID: '1.1', container: 'TCGA-55-8207-01A-01-TS1' },
  { SeriesInstanceUID: '1.2', container: 'TCGA-55-8207-01Z-00-DX1' },
  { SeriesInstanceUID: '1.3', container: 'TCGA-55-8207-01A-01-BS1' },
]

/**
 * Load the study with a search that answers `searchOrder` and retrievals
 * that finish in `arrivalOrder`. Returns the slides, the series order
 * `createSlides` was given, and the order the retrievals really finished in.
 */
async function load(
  searchOrder: TestSeries[],
  arrivalOrder: string[],
): Promise<{ slides: Slide[]; seriesOrder: string[]; finished: string[] }> {
  const pending = new Map<string, () => void>()
  const client = {
    searchForSeries: vi.fn(() =>
      Promise.resolve(
        searchOrder.map(({ SeriesInstanceUID, SeriesNumber }) => ({
          SeriesInstanceUID,
          SeriesNumber,
        })),
      ),
    ),
    retrieveSeriesMetadata: vi.fn(
      ({ seriesInstanceUID }: { seriesInstanceUID: string }) =>
        new Promise((resolve) => {
          const series = searchOrder.find(
            (item) => item.SeriesInstanceUID === seriesInstanceUID,
          )
          pending.set(seriesInstanceUID, () =>
            resolve(series === undefined ? [] : seriesMetadata(series)),
          )
        }),
    ),
  } as unknown as DicomWebManager
  const onSuccess = vi.fn()
  const onError = vi.fn()
  vi.mocked(createSlides).mockClear()
  built.length = 0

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
    const builtBefore = built.length
    pending.get(uid)?.()
    /** Wait until this retrieval's images are built before the next one */
    await vi.waitFor(() => {
      expect(built.length).toBeGreaterThan(builtBefore)
    })
  }
  await done

  expect(onError).not.toHaveBeenCalled()
  const images = vi.mocked(createSlides).mock.calls[0][0]
  return {
    slides: onSuccess.mock.calls[0][0] as Slide[],
    seriesOrder: images.map((series) => series[0].SeriesInstanceUID),
    finished: [...built],
  }
}

describe('fetchImageMetadata', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [['1.1', '1.2', '1.3']],
    [['1.3', '1.2', '1.1']],
    [['1.2', '1.3', '1.1']],
  ])('keeps series order and slide order when retrievals finish in order %j', async (arrivalOrder) => {
    const { slides, seriesOrder, finished } = await load(
      TCGA_SERIES,
      arrivalOrder,
    )
    expect(finished).toEqual(arrivalOrder)
    expect(seriesOrder).toEqual(['1.1', '1.2', '1.3'])
    expect(slides.map((slide) => slide.containerIdentifier)).toEqual([
      'TCGA-55-8207-01A-01-BS1',
      'TCGA-55-8207-01A-01-TS1',
      'TCGA-55-8207-01Z-00-DX1',
    ])
  })

  it('puts series in series order whatever order the search answers', async () => {
    const shuffled = [TCGA_SERIES[2], TCGA_SERIES[0], TCGA_SERIES[1]]
    const { seriesOrder } = await load(shuffled, ['1.2', '1.1', '1.3'])
    expect(seriesOrder).toEqual(['1.1', '1.2', '1.3'])
  })

  it.each([
    [
      ['2.9', '2.1'],
      ['2.1', '2.9'],
    ],
    [
      ['2.1', '2.9'],
      ['2.9', '2.1'],
    ],
  ])('builds a slide of several series from the same first series (search %j, arrival %j)', async (searchUIDs, arrivalOrder) => {
    /** Two series of one slide; Series Number 1 comes first */
    const series: TestSeries[] = [
      { SeriesInstanceUID: '2.9', SeriesNumber: 1, container: 'SLIDE-1' },
      { SeriesInstanceUID: '2.1', SeriesNumber: 2, container: 'SLIDE-1' },
    ]
    const searchOrder = searchUIDs.flatMap((uid) =>
      series.filter((item) => item.SeriesInstanceUID === uid),
    )
    const { slides } = await load(searchOrder, arrivalOrder)
    expect(slides).toHaveLength(1)
    expect(slides[0].volumeImages[0].SeriesInstanceUID).toBe('2.9')
  })
})
