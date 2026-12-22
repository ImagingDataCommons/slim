import type DicomWebManager from '../../../../DicomWebManager'
import { notifyVisualizationError } from '../derivedDataContext'
import {
  compareSeries,
  loadSeriesMetadata,
  SERIES_ORDER_WAIT_MS,
} from '../loadSeriesMetadata'

vi.mock('dicom-microscopy-viewer', () => ({
  metadata: { formatMetadata: (raw: unknown) => ({ dataset: raw }) },
}))
vi.mock('../../../../utils/logger')
vi.mock('../derivedDataContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../derivedDataContext')>()),
  notifyVisualizationError: vi.fn(),
}))

function failingClient(): DicomWebManager {
  return {
    searchForSeries: vi.fn(async () => {
      throw new Error('search failed')
    }),
  } as unknown as DicomWebManager
}

describe('loadSeriesMetadata', () => {
  beforeEach(() => {
    vi.mocked(notifyVisualizationError).mockClear()
  })

  it('reports a failed search', async () => {
    await expect(
      loadSeriesMetadata({
        client: failingClient(),
        studyInstanceUID: '1',
        modality: 'SEG',
        label: 'Segmentation',
        onMetadata: vi.fn(),
      }),
    ).rejects.toThrow('search failed')
    expect(notifyVisualizationError).toHaveBeenCalledWith(
      'Search for Segmentation instances failed.',
    )
  })

  it('passes series on in series order, whatever order they arrive in', async () => {
    const series = [
      { SeriesInstanceUID: '1.3', SeriesNumber: 3 },
      { SeriesInstanceUID: '1.1', SeriesNumber: 1 },
      { SeriesInstanceUID: '1.2', SeriesNumber: 2 },
    ]
    /** Retrievals finish in reverse series order: 3, then 2, then 1 */
    const finish = new Map<string, () => void>()
    const client = {
      searchForSeries: vi.fn(() => Promise.resolve(series)),
      retrieveSeriesMetadata: vi.fn(
        async ({ seriesInstanceUID }: { seriesInstanceUID: string }) => {
          await new Promise<void>((resolve) => {
            finish.set(seriesInstanceUID, resolve)
          })
          return [{ uid: seriesInstanceUID }]
        },
      ),
    } as unknown as DicomWebManager
    const received: string[] = []
    const loading = loadSeriesMetadata({
      client,
      studyInstanceUID: '1',
      modality: 'SEG',
      label: 'Segmentation',
      onMetadata: (metadata) => {
        received.push((metadata[0] as unknown as { uid: string }).uid)
      },
    })
    await vi.waitFor(() => expect(finish.size).toBe(3))
    finish.get('1.3')?.()
    finish.get('1.2')?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    /** Held back until the first series is in */
    expect(received).toEqual([])
    finish.get('1.1')?.()
    await loading
    expect(received).toEqual(['1.1', '1.2', '1.3'])
  })

  it('does not hold back the series after a failed one', async () => {
    const client = {
      searchForSeries: vi.fn(() =>
        Promise.resolve([
          { SeriesInstanceUID: '1.1', SeriesNumber: 1 },
          { SeriesInstanceUID: '1.2', SeriesNumber: 2 },
        ]),
      ),
      retrieveSeriesMetadata: vi.fn(
        ({ seriesInstanceUID }: { seriesInstanceUID: string }) =>
          seriesInstanceUID === '1.1'
            ? Promise.reject(new Error('not found'))
            : Promise.resolve([{ uid: seriesInstanceUID }]),
      ),
    } as unknown as DicomWebManager
    const onMetadata = vi.fn()
    await loadSeriesMetadata({
      client,
      studyInstanceUID: '1',
      modality: 'SEG',
      label: 'Segmentation',
      onMetadata,
    })
    expect(onMetadata).toHaveBeenCalledTimes(1)
    expect(onMetadata).toHaveBeenCalledWith([{ uid: '1.2' }])
    expect(notifyVisualizationError).toHaveBeenCalledWith(
      'Retrieval of metadata of Segmentation instances failed.',
    )
  })

  it('stops holding series back behind one that is still loading', async () => {
    vi.useFakeTimers()
    try {
      const finish = new Map<string, () => void>()
      const client = {
        searchForSeries: vi.fn(() =>
          Promise.resolve([
            { SeriesInstanceUID: '1.1', SeriesNumber: 1 },
            { SeriesInstanceUID: '1.2', SeriesNumber: 2 },
            { SeriesInstanceUID: '1.3', SeriesNumber: 3 },
          ]),
        ),
        retrieveSeriesMetadata: vi.fn(
          async ({ seriesInstanceUID }: { seriesInstanceUID: string }) => {
            await new Promise<void>((resolve) => {
              finish.set(seriesInstanceUID, resolve)
            })
            return [{ uid: seriesInstanceUID }]
          },
        ),
      } as unknown as DicomWebManager
      const received: string[] = []
      let isDone = false
      const loading = loadSeriesMetadata({
        client,
        studyInstanceUID: '1',
        modality: 'SEG',
        label: 'Segmentation',
        onMetadata: (metadata) => {
          received.push((metadata[0] as unknown as { uid: string }).uid)
        },
      }).then(() => {
        isDone = true
      })
      await vi.waitFor(() => expect(finish.size).toBe(3))
      finish.get('1.2')?.()
      await vi.advanceTimersByTimeAsync(SERIES_ORDER_WAIT_MS / 2)
      /** A later arrival does not renew the wait for 1.1 */
      finish.get('1.3')?.()
      await vi.advanceTimersByTimeAsync(SERIES_ORDER_WAIT_MS / 2 - 1)
      expect(received).toEqual([])
      await vi.advanceTimersByTimeAsync(1)
      expect(received).toEqual(['1.2', '1.3'])
      expect(isDone).toBe(false)
      /** The slow one is added when it arrives, and loading settles */
      finish.get('1.1')?.()
      await loading
      expect(received).toEqual(['1.2', '1.3', '1.1'])
      expect(isDone).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops waiting and adds nothing once the viewer is gone', async () => {
    vi.useFakeTimers()
    try {
      const finish = new Map<string, () => void>()
      const client = {
        searchForSeries: vi.fn(() =>
          Promise.resolve([
            { SeriesInstanceUID: '1.1', SeriesNumber: 1 },
            { SeriesInstanceUID: '1.2', SeriesNumber: 2 },
          ]),
        ),
        retrieveSeriesMetadata: vi.fn(
          async ({ seriesInstanceUID }: { seriesInstanceUID: string }) => {
            await new Promise<void>((resolve) => {
              finish.set(seriesInstanceUID, resolve)
            })
            return [{ uid: seriesInstanceUID }]
          },
        ),
      } as unknown as DicomWebManager
      let isCurrent = true
      const onMetadata = vi.fn()
      let isDone = false
      void loadSeriesMetadata({
        client,
        studyInstanceUID: '1',
        modality: 'SEG',
        label: 'Segmentation',
        onMetadata,
        isCurrent: () => isCurrent,
      }).then(() => {
        isDone = true
      })
      await vi.waitFor(() => expect(finish.size).toBe(2))
      finish.get('1.2')?.()
      await vi.advanceTimersByTimeAsync(0)
      /** 1.2 waits for 1.1; the viewer goes */
      isCurrent = false
      await vi.advanceTimersByTimeAsync(SERIES_ORDER_WAIT_MS)
      expect(onMetadata).not.toHaveBeenCalled()
      expect(isDone).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
      finish.get('1.1')?.()
      await vi.advanceTimersByTimeAsync(0)
      expect(onMetadata).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not show the error of a viewer that is gone', async () => {
    await expect(
      loadSeriesMetadata({
        client: failingClient(),
        studyInstanceUID: '1',
        modality: 'SEG',
        label: 'Segmentation',
        onMetadata: vi.fn(),
        isCurrent: () => false,
      }),
    ).rejects.toThrow('search failed')
    expect(notifyVisualizationError).not.toHaveBeenCalled()
  })
})

describe('compareSeries', () => {
  it('orders by Series Number, unnumbered series last, then by UID', () => {
    const series = [
      { SeriesInstanceUID: '1.9' },
      { SeriesInstanceUID: '1.8', SeriesNumber: ' ' as unknown as number },
      { SeriesInstanceUID: '1.5', SeriesNumber: 10 },
      { SeriesInstanceUID: '1.4', SeriesNumber: 2 },
      { SeriesInstanceUID: '1.2' },
      { SeriesInstanceUID: '1.3', SeriesNumber: 2 },
    ]
    expect(
      [...series]
        .sort(
          compareSeries as (
            a: (typeof series)[0],
            b: (typeof series)[0],
          ) => number,
        )
        .map((s) => s.SeriesInstanceUID),
    ).toEqual(['1.3', '1.4', '1.5', '1.2', '1.8', '1.9'])
  })
})
