import { renderHook, waitFor } from '@testing-library/react'
import type { metadata } from 'dicom-microscopy-viewer'
/** skipcq: JS-C1003 */
import type * as dwc from 'dicomweb-client'

import DicomWebManager from '../../../../DicomWebManager'
import { useModalityBackfill } from '../useModalityBackfill'

function study(uid: string, modalities?: string[]): metadata.Study {
  return {
    StudyInstanceUID: uid,
    ModalitiesInStudy: modalities,
  } as unknown as metadata.Study
}

function seriesOf(...modalities: string[]): dwc.api.Series[] {
  return modalities.map((modality) => ({
    '00080060': { vr: 'CS', Value: [modality] },
  })) as dwc.api.Series[]
}

function createClient(
  searchForSeries: DicomWebManager['searchForSeries'],
): DicomWebManager {
  const manager = new DicomWebManager({
    baseUri: 'http://mockserver.org',
    settings: [{ id: 'mock', path: '/dicomweb', write: false }],
  })
  manager.searchForSeries = searchForSeries
  return manager
}

describe('useModalityBackfill', () => {
  it('queries only the studies without modalities', async () => {
    const searchForSeries = vi.fn(async () => seriesOf('SM', 'ANN', 'SM'))
    const client = createClient(searchForSeries)
    const studies = [study('with', ['SM']), study('without')]
    const { result } = renderHook(() => useModalityBackfill(client, studies))

    await waitFor(() =>
      expect(result.current.get('without')).toEqual(['ANN', 'SM']),
    )
    expect(searchForSeries).toHaveBeenCalledTimes(1)
    expect(searchForSeries).toHaveBeenCalledWith({
      studyInstanceUID: 'without',
      request: { signal: expect.any(AbortSignal) },
    })
  })

  it('does not ask again for a study it already looked up', async () => {
    const searchForSeries = vi.fn(async () => seriesOf('SM'))
    const client = createClient(searchForSeries)
    const first = [study('a')]
    const second = [study('b')]
    const { result, rerender } = renderHook(
      ({ studies }: { studies: metadata.Study[] }) =>
        useModalityBackfill(client, studies),
      { initialProps: { studies: first } },
    )
    await waitFor(() => expect(result.current.has('a')).toBe(true))

    rerender({ studies: second })
    await waitFor(() => expect(result.current.has('b')).toBe(true))
    rerender({ studies: first })

    expect(result.current.get('a')).toEqual(['SM'])
    expect(searchForSeries).toHaveBeenCalledTimes(2)
  })

  it('keeps no answers across servers', async () => {
    const first = createClient(vi.fn(async () => seriesOf('SM')))
    const second = createClient(vi.fn(async () => seriesOf('SR')))
    const studies = [study('a')]
    const { result, rerender } = renderHook(
      ({ client }: { client: DicomWebManager }) =>
        useModalityBackfill(client, studies),
      { initialProps: { client: first } },
    )
    await waitFor(() => expect(result.current.get('a')).toEqual(['SM']))

    rerender({ client: second })
    await waitFor(() => expect(result.current.get('a')).toEqual(['SR']))
  })

  it('asks again about a study whose series query failed', async () => {
    let isDown = true
    const searchForSeries = vi.fn(async () => {
      if (isDown) throw new Error('network')
      return seriesOf('SM')
    }) as unknown as DicomWebManager['searchForSeries']
    const client = createClient(searchForSeries)
    const { result, rerender } = renderHook(
      ({ studies }) => useModalityBackfill(client, studies),
      { initialProps: { studies: [study('a')] } },
    )
    await waitFor(() => expect(searchForSeries).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(result.current.has('a')).toBe(false)

    isDown = false
    rerender({ studies: [study('a'), study('b')] })
    await waitFor(() => expect(result.current.get('a')).toEqual(['SM']))
  })

  it('shows answers as they arrive instead of after the whole page', async () => {
    let releaseSlow: (() => void) | undefined
    const searchForSeries = vi.fn(
      async ({ studyInstanceUID }: { studyInstanceUID?: string }) => {
        if (studyInstanceUID === 'slow') {
          await new Promise<void>((resolve) => {
            releaseSlow = resolve
          })
        }
        return seriesOf('SM')
      },
    ) as unknown as DicomWebManager['searchForSeries']
    const client = createClient(searchForSeries)
    const studies = [study('slow'), study('fast')]
    const { result } = renderHook(() => useModalityBackfill(client, studies))

    await waitFor(() => expect(result.current.get('fast')).toEqual(['SM']))
    expect(result.current.has('slow')).toBe(false)

    releaseSlow?.()
    await waitFor(() => expect(result.current.get('slow')).toEqual(['SM']))
  })

  it('aborts the series queries in flight when it unmounts', async () => {
    const signals: AbortSignal[] = []
    const searchForSeries = vi.fn(
      async (options?: dwc.api.SearchForSeriesOptions) => {
        if (options?.request?.signal !== undefined) {
          signals.push(options.request.signal)
        }
        return await new Promise<dwc.api.Series[]>(() => undefined)
      },
    )
    const client = createClient(searchForSeries)
    const { unmount } = renderHook(() =>
      useModalityBackfill(client, [study('a'), study('b')]),
    )
    await waitFor(() => expect(signals).toHaveLength(2))
    expect(signals.some((signal) => signal.aborted)).toBe(false)

    unmount()

    expect(signals.every((signal) => signal.aborted)).toBe(true)
  })

  it('aborts the series queries in flight when the server changes', async () => {
    const signals: AbortSignal[] = []
    const pending = vi.fn(async (options?: dwc.api.SearchForSeriesOptions) => {
      if (options?.request?.signal !== undefined) {
        signals.push(options.request.signal)
      }
      return await new Promise<dwc.api.Series[]>(() => undefined)
    })
    const first = createClient(pending)
    const second = createClient(vi.fn(() => Promise.resolve(seriesOf('SM'))))
    const studies = [study('a')]
    const { result, rerender } = renderHook(
      ({ client }: { client: DicomWebManager }) =>
        useModalityBackfill(client, studies),
      { initialProps: { client: first } },
    )
    await waitFor(() => expect(signals).toHaveLength(1))

    rerender({ client: second })

    expect(signals[0].aborted).toBe(true)
    await waitFor(() => expect(result.current.get('a')).toEqual(['SM']))
  })
})
