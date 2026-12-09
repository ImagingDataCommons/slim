import { act, renderHook, waitFor } from '@testing-library/react'
/** skipcq: JS-C1003 */
import type * as dwc from 'dicomweb-client'

import DicomWebManager from '../../../../DicomWebManager'
import { StorageClasses } from '../../../../data/uids'
import NotificationMiddleware from '../../../../services/NotificationMiddleware'
import { useStudies } from '../useStudies'

type Clients = { [key: string]: DicomWebManager }

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function element(
  vr: string,
  Value?: string[] | number[],
): dwc.api.MetadataElement {
  return Value === undefined ? { vr } : { vr, Value }
}

function studyJson(uid: string, modalities?: string[]): dwc.api.Study {
  return {
    '0020000D': element('UI', [uid]),
    '00200010': element('SH'),
    '00080020': element('DA', ['20260901']),
    '00080030': element('TM'),
    '00080050': element('SH'),
    '00100020': element('LO'),
    '00100030': element('DA'),
    '00100040': element('CS'),
    '00100010': element('PN'),
    '00080061': element('CS', modalities),
    '00201206': element('IS', [1]),
    '00201208': element('IS', [1]),
  }
}

function createClients(
  searchForStudies: DicomWebManager['searchForStudies'],
): Clients {
  const manager = new DicomWebManager({
    baseUri: 'http://mockserver.org',
    settings: [{ id: 'mock', path: '/dicomweb', write: false }],
  })
  manager.searchForStudies = searchForStudies
  return { [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]: manager }
}

const uids = (studies: Array<{ StudyInstanceUID: string }>): string[] =>
  studies.map((study) => study.StudyInstanceUID)

describe('useStudies', () => {
  it('stops loading without a slide microscopy client', async () => {
    const { result } = renderHook(() => useStudies({ clients: {} }))
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.studies).toEqual([])
  })

  it('loads the studies of the current server', async () => {
    const clients = createClients(async () => [studyJson('1.1', ['SM'])])
    const { result } = renderHook(() => useStudies({ clients }))

    expect(result.current.isLoading).toBe(true)
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(uids(result.current.studies)).toEqual(['1.1'])
  })

  it('drops results of a superseded search', async () => {
    const slow = deferred<dwc.api.Study[]>()
    const oldClients = createClients(async () => await slow.promise)
    const newClients = createClients(async () => [studyJson('new', ['SM'])])

    const { result, rerender } = renderHook(
      ({ clients }: { clients: Clients }) => useStudies({ clients }),
      { initialProps: { clients: oldClients } },
    )
    await waitFor(() => expect(result.current.isLoading).toBe(true))
    rerender({ clients: newClients })
    expect(result.current.studies).toEqual([])
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    await act(async () => {
      slow.resolve([studyJson('old-1', ['SM']), studyJson('old-2', ['SM'])])
      await slow.promise
    })

    expect(uids(result.current.studies)).toEqual(['new'])
  })

  it('cancels the request of a superseded search', () => {
    let signal: AbortSignal | undefined
    const oldClients = createClients((options) => {
      signal = options.request?.signal
      return new Promise<dwc.api.Study[]>(() => undefined)
    })
    const newClients = createClients(() => Promise.resolve([]))
    const { rerender } = renderHook(
      ({ clients }: { clients: Clients }) => useStudies({ clients }),
      { initialProps: { clients: oldClients } },
    )
    expect(signal?.aborted).toBe(false)

    rerender({ clients: newClients })

    expect(signal?.aborted).toBe(true)
  })

  it("never shows the previous server's studies for the new one", async () => {
    const oldClients = createClients(async () => [studyJson('old', ['SM'])])
    const newClients = createClients(
      () => new Promise<dwc.api.Study[]>(() => undefined),
    )
    const renders: Array<{ clients: Clients; uids: string[] }> = []
    const { result, rerender } = renderHook(
      ({ clients }: { clients: Clients }) => {
        const value = useStudies({ clients })
        renders.push({ clients, uids: uids(value.studies) })
        return value
      },
      { initialProps: { clients: oldClients } },
    )
    await waitFor(() => expect(uids(result.current.studies)).toEqual(['old']))

    rerender({ clients: newClients })

    const afterSwitch = renders.filter(
      (render) => render.clients === newClients,
    )
    expect(afterSwitch.length).toBeGreaterThan(0)
    for (const render of afterSwitch) expect(render.uids).toEqual([])
    expect(result.current.isLoading).toBe(true)
  })

  it('reports a failed search', async () => {
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const clients = createClients(async () => {
      throw new Error('network')
    })
    const { result } = renderHook(() => useStudies({ clients }))

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(onError).toHaveBeenCalledTimes(1)
    expect(result.current.studies).toEqual([])

    onError.mockRestore()
    errorSpy.mockRestore()
  })
})
