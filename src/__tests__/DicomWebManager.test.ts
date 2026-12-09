/** skipcq: JS-C1003 */

import type * as dwc from 'dicomweb-client'
import type { Mock } from 'vitest'

import DicomWebManager from '../DicomWebManager'
import NotificationMiddleware from '../services/NotificationMiddleware'

interface StubClient {
  baseURL: string
  headers: Record<string, string>
  searchForStudies: Mock
  searchForSeries: Mock
  searchForInstances: Mock
  retrieveStudyMetadata: Mock
  retrieveSeriesMetadata: Mock
  retrieveInstance: Mock
  retrieveInstanceMetadata: Mock
  retrieveInstanceFrames: Mock
  retrieveInstanceRendered: Mock
  retrieveInstanceFramesRendered: Mock
  retrieveBulkData: Mock
  storeInstances: Mock
}

interface ManagerInternals {
  stores: Array<{
    id: string
    read: boolean
    write: boolean
    client: StubClient
  }>
}

const makeStubClient = (id: string): StubClient => ({
  baseURL: `https://example.test/${id}/dicomWeb`,
  headers: {},
  searchForStudies: vi.fn(),
  searchForSeries: vi.fn(),
  searchForInstances: vi.fn(),
  retrieveStudyMetadata: vi.fn(),
  retrieveSeriesMetadata: vi.fn(),
  retrieveInstance: vi.fn(),
  retrieveInstanceMetadata: vi.fn(),
  retrieveInstanceFrames: vi.fn(),
  retrieveInstanceRendered: vi.fn(),
  retrieveInstanceFramesRendered: vi.fn(),
  retrieveBulkData: vi.fn(),
  storeInstances: vi.fn(),
})

/**
 * Replace the underlying dwc client of every store with a stub so we can test
 * the multi-store search/retrieve semantics without making real HTTP requests.
 */
const stubManagerClients = (
  manager: DicomWebManager,
  stubs: StubClient[],
): void => {
  const internals = manager as unknown as ManagerInternals
  expect(internals.stores.length).toBe(stubs.length)
  internals.stores.forEach((store, i) => {
    store.client = stubs[i]
  })
}

const baseUri = 'https://example.test'

/** Lets failure reports, which run after a search returns, finish */
const settleReports = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/** Error shaped like the one dicomweb-client rejects with. */
const httpError = (status: number): Error & { status: number } =>
  Object.assign(new Error(`request failed (${status})`), { status })

/** Policy that treats every origin as already approved. */
const allowAllPolicy = (
  token = 'Bearer abc',
): {
  isPreAuthorized: Mock
  requestAuthorization: Mock
} => ({
  isPreAuthorized: vi.fn().mockReturnValue(true),
  requestAuthorization: vi.fn().mockResolvedValue(token),
})

/** Policy that grants only when challenged, mimicking the consent prompt. */
const consentPolicy = (
  approved: boolean,
  token = 'Bearer abc',
): {
  isPreAuthorized: Mock
  requestAuthorization: Mock
} => ({
  isPreAuthorized: vi.fn().mockReturnValue(false),
  requestAuthorization: vi.fn().mockResolvedValue(approved ? token : undefined),
})

/**
 * Policy that records a grant per origin, as the real one does by persisting
 * the decision. Needed to exercise propagation: once an origin is approved,
 * every store on it becomes eligible, not just the one that was refused.
 */
const recordingPolicy = (
  token = 'Bearer abc',
): {
  isPreAuthorized: Mock
  requestAuthorization: Mock
  granted: Set<string>
} => {
  const granted = new Set<string>()
  return {
    granted,
    isPreAuthorized: vi.fn((origin: string) => granted.has(origin)),
    requestAuthorization: vi.fn(async (origin: string) => {
      granted.add(origin)
      return await Promise.resolve(token)
    }),
  }
}

describe('DicomWebManager - multi-store search', () => {
  it('keeps the store a retrieve found working across later searches', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])
    const row = {
      '0020000D': { vr: 'UI', Value: ['1.2.3'] },
      '0020000E': { vr: 'UI', Value: ['1.2.3.9'] },
    }
    const series = { studyInstanceUID: '1.2.3', seriesInstanceUID: '1.2.3.9' }
    /** The primary lists the series but cannot serve its metadata */
    primaryStub.retrieveSeriesMetadata.mockRejectedValue(httpError(404))
    secondaryStub.retrieveSeriesMetadata.mockResolvedValue([])
    await manager.retrieveSeriesMetadata(series)
    primaryStub.retrieveSeriesMetadata.mockClear()
    primaryStub.searchForSeries.mockResolvedValue([row])
    secondaryStub.searchForSeries.mockResolvedValue([row])

    await manager.searchForSeries({
      studyInstanceUID: '1.2.3',
    } as dwc.api.SearchForSeriesOptions)
    await manager.retrieveSeriesMetadata(series)

    expect(primaryStub.retrieveSeriesMetadata).not.toHaveBeenCalled()
  })

  it('remembers the first configured store with a series, not the fastest', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])
    const row = {
      '0020000D': { vr: 'UI', Value: ['1.2.3'] },
      '0020000E': { vr: 'UI', Value: ['1.2.3.9'] },
    }
    primaryStub.searchForSeries.mockImplementation(
      async () =>
        await new Promise((resolve) => setTimeout(() => resolve([row]), 5)),
    )
    secondaryStub.searchForSeries.mockResolvedValue([row])
    primaryStub.retrieveSeriesMetadata.mockResolvedValue([])

    await manager.searchForSeries({
      studyInstanceUID: '1.2.3',
    } as dwc.api.SearchForSeriesOptions)
    await manager.retrieveSeriesMetadata({
      studyInstanceUID: '1.2.3',
      seriesInstanceUID: '1.2.3.9',
    })

    expect(primaryStub.retrieveSeriesMetadata).toHaveBeenCalledTimes(1)
    expect(secondaryStub.retrieveSeriesMetadata).not.toHaveBeenCalled()
  })

  it('retrieves a searched series from the store that has it first', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    secondaryStub.searchForSeries.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.9'] },
      },
    ])
    secondaryStub.retrieveSeriesMetadata.mockResolvedValue([])

    await manager.searchForSeries({
      studyInstanceUID: '1.2.3',
      queryParams: { SeriesInstanceUID: '1.2.3.9' },
    } as dwc.api.SearchForSeriesOptions)
    await manager.retrieveSeriesMetadata({
      studyInstanceUID: '1.2.3',
      seriesInstanceUID: '1.2.3.9',
    })

    expect(primaryStub.retrieveSeriesMetadata).not.toHaveBeenCalled()
    expect(secondaryStub.retrieveSeriesMetadata).toHaveBeenCalledTimes(1)
  })

  it('retrieves frames from the server another manager found the series on', async () => {
    /**
     * SEG series are searched through the Segmentation manager, LABELMAP
     * frames retrieved through the Labelmap Segmentation one; both are built
     * from the same server settings.
     */
    const settings = [
      { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
      { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
    ]
    const searching = new DicomWebManager({ baseUri, settings })
    const retrieving = new DicomWebManager({ baseUri, settings })
    const search = [makeStubClient('primary'), makeStubClient('gcp')]
    const retrieve = [makeStubClient('primary'), makeStubClient('gcp')]
    stubManagerClients(searching, search)
    stubManagerClients(retrieving, retrieve)
    search[0].searchForSeries.mockResolvedValue([])
    search[1].searchForSeries.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['7.7'] },
        '0020000E': { vr: 'UI', Value: ['7.7.1'] },
      },
    ])
    retrieve[0].retrieveInstanceFrames.mockRejectedValue(httpError(404))
    retrieve[1].retrieveInstanceFrames.mockResolvedValue([new ArrayBuffer(1)])

    await searching.searchForSeries({ studyInstanceUID: '7.7' })
    await retrieving.retrieveInstanceFrames({
      studyInstanceUID: '7.7',
      seriesInstanceUID: '7.7.1',
      sopInstanceUID: '7.7.1.1',
      frameNumbers: [1],
    })

    expect(retrieve[0].retrieveInstanceFrames).not.toHaveBeenCalled()
    expect(retrieve[1].retrieveInstanceFrames).toHaveBeenCalledTimes(1)
  })

  it('merges searchForSeries results across stores and de-duplicates by SeriesInstanceUID', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.searchForSeries.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.A'] },
        '00080060': { vr: 'CS', Value: ['ANN'] },
      },
      /** Same SeriesInstanceUID appears in both stores; should be deduped. */
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.SHARED'] },
        '00080060': { vr: 'CS', Value: ['SR'] },
      },
    ])
    secondaryStub.searchForSeries.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.B'] },
        '00080060': { vr: 'CS', Value: ['PM'] },
      },
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.SHARED'] },
        '00080060': { vr: 'CS', Value: ['SR'] },
      },
    ])

    const merged = await manager.searchForSeries({
      studyInstanceUID: '1.2.3',
    } as dwc.api.SearchForSeriesOptions)

    expect(primaryStub.searchForSeries).toHaveBeenCalledTimes(1)
    expect(secondaryStub.searchForSeries).toHaveBeenCalledTimes(1)
    expect(merged.length).toBe(3)
    const seriesUIDs = (
      merged as unknown as Array<Record<string, { Value?: string[] }>>
    )
      .map((m) => m['0020000E']?.Value?.[0])
      .sort()
    expect(seriesUIDs).toEqual(['1.2.3.A', '1.2.3.B', '1.2.3.SHARED'])
  })

  it('still returns results from the other store when one store fails', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.searchForSeries.mockRejectedValue(new Error('boom'))
    secondaryStub.searchForSeries.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.B'] },
      },
    ])

    const merged = await manager.searchForSeries({
      studyInstanceUID: '1.2.3',
    } as dwc.api.SearchForSeriesOptions)

    expect(merged.length).toBe(1)
    expect(
      (merged[0] as unknown as Record<string, { Value?: string[] }>)['0020000E']
        ?.Value?.[0],
    ).toBe('1.2.3.B')
  })

  it('reports a store that fails a search the others answer, once', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/store', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    primaryStub.searchForInstances.mockResolvedValue([])
    gcpStub.searchForSeries.mockRejectedValue(httpError(404))
    gcpStub.searchForInstances.mockRejectedValue(httpError(404))
    /** A wrong URL fails the plain study search too */
    gcpStub.searchForStudies.mockRejectedValue(httpError(404))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await manager.searchForInstances({ studyInstanceUID: '1.2.3' })
    await settleReports()

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][1].message).toMatch(
      /"gcp" at https:\/\/gcp\.test\/store could not be searched \(HTTP 404\)/,
    )
    onError.mockRestore()
  })

  it('reports a failing server once across the managers that share it', async () => {
    /** One manager per storage class, all built from the same settings */
    const settings = [
      { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
      { id: 'gcp', url: 'https://gcp.test/shared-store', write: false },
    ]
    const managers = [0, 1, 2].map(
      () => new DicomWebManager({ baseUri, settings }),
    )
    for (const manager of managers) {
      const primaryStub = makeStubClient('primary')
      const gcpStub = makeStubClient('gcp')
      stubManagerClients(manager, [primaryStub, gcpStub])
      primaryStub.searchForSeries.mockResolvedValue([])
      gcpStub.searchForSeries.mockRejectedValue(httpError(0))
    }
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    for (const manager of managers) {
      await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    }
    await settleReports()

    expect(onError).toHaveBeenCalledTimes(1)
    /** No status (e.g. a CORS-blocked 404 or no network): not reached */
    expect(onError.mock.calls[0][1].message).not.toMatch(/HTTP/)
    expect(onError.mock.calls[0][1].message).toMatch(
      /could not be reached or searched.*network connection/,
    )
    onError.mockRestore()
  })

  it('does not report a 404 for a study the store does not hold', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'other', url: 'https://other.test/dicomWeb', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const otherStub = makeStubClient('other')
    stubManagerClients(manager, [primaryStub, otherStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    primaryStub.searchForInstances.mockResolvedValue([])
    /** Some servers answer a search scoped to an unknown study with 404 */
    otherStub.searchForSeries.mockRejectedValue(httpError(404))
    otherStub.searchForInstances.mockRejectedValue(httpError(404))
    otherStub.searchForStudies.mockResolvedValue([])
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await manager.searchForInstances({ studyInstanceUID: '1.2.3' })
    await settleReports()

    expect(onError).not.toHaveBeenCalled()
    /** Checked once: the server is known to answer from then on */
    expect(otherStub.searchForStudies).toHaveBeenCalledTimes(1)
    onError.mockRestore()
  })

  /** A manager whose second store answers scoped searches with 404 */
  const managerWithScoped404 = (
    id: string,
  ): { manager: DicomWebManager; other: StubClient } => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id, url: `https://${id}.test/dicomWeb`, write: false },
      ],
    })
    const primary = makeStubClient('primary')
    const other = makeStubClient(id)
    stubManagerClients(manager, [primary, other])
    primary.searchForSeries.mockResolvedValue([])
    primary.searchForInstances.mockResolvedValue([])
    other.searchForSeries.mockRejectedValue(httpError(404))
    other.searchForInstances.mockRejectedValue(httpError(404))
    return { manager, other }
  }

  it('probes a store once for searches that fail together', async () => {
    const { manager, other } = managerWithScoped404('together')
    other.searchForStudies.mockResolvedValue([])
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await Promise.all([
      manager.searchForSeries({ studyInstanceUID: '1.2.3' }),
      manager.searchForInstances({ studyInstanceUID: '1.2.3' }),
      manager.searchForSeries({ studyInstanceUID: '4.5.6' }),
    ])
    await settleReports()

    expect(other.searchForStudies).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
    onError.mockRestore()
  })

  it('probes the store again once its answer is old', async () => {
    const { manager, other } = managerWithScoped404('later')
    other.searchForStudies
      .mockResolvedValueOnce([])
      .mockRejectedValue(httpError(404))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)
    const now = vi.spyOn(Date, 'now').mockReturnValue(0)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()
    expect(onError).not.toHaveBeenCalled()

    /** Past the five minutes an answer stands: the store now fails */
    now.mockReturnValue(5 * 60 * 1000 + 1)
    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()

    expect(other.searchForStudies).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenCalledTimes(1)
    now.mockRestore()
    onError.mockRestore()
  })

  it('takes a refused or rejected probe as a server that answers', async () => {
    const policy = consentPolicy(true)
    for (const status of [400, 401, 403]) {
      const { manager, other } = managerWithScoped404(`refuses-${status}`)
      manager.setAuthorizationPolicy(policy)
      other.searchForStudies.mockRejectedValue(httpError(status))
      const onError = vi
        .spyOn(NotificationMiddleware, 'onError')
        .mockImplementation(() => undefined)

      await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
      await settleReports()

      expect(onError).not.toHaveBeenCalled()
      onError.mockRestore()
    }
    /** The probe never asks for authorization */
    expect(policy.requestAuthorization).not.toHaveBeenCalled()
  })

  it('logs a report that fails instead of rejecting unhandled', async () => {
    const { manager, other } = managerWithScoped404('throws')
    other.searchForStudies.mockRejectedValue(httpError(404))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => {
        throw new Error('subscriber failed')
      })
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()

    expect(consoleError).toHaveBeenCalledWith(
      'failed to report a failed search:',
      expect.any(Error),
    )
    consoleError.mockRestore()
    onError.mockRestore()
  })

  it('reports a later failure of another kind for the same server', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/flaky', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    gcpStub.searchForSeries
      .mockRejectedValueOnce(httpError(0))
      .mockRejectedValueOnce(httpError(0))
      .mockRejectedValue(httpError(503))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    for (let i = 0; i < 3; i++) {
      await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    }
    await settleReports()

    const messages = onError.mock.calls.map(([, error]) => error.message)
    expect(messages).toHaveLength(2)
    expect(messages[0]).toMatch(/could not be reached/)
    expect(messages[1]).toMatch(/could not be searched \(HTTP 503\)/)
    onError.mockRestore()
  })

  it("leaves an HTTP 500 to the app's server error notice", async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    gcpStub.searchForSeries.mockRejectedValue(httpError(500))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()

    expect(onError).not.toHaveBeenCalled()
    onError.mockRestore()
  })

  it('does not report a store whose search was cancelled', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForStudies.mockResolvedValue([])
    const controller = new AbortController()
    controller.abort()
    gcpStub.searchForStudies.mockRejectedValue(controller.signal.reason)
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForStudies({ request: { signal: controller.signal } })
    await settleReports()

    expect(onError).not.toHaveBeenCalled()
    onError.mockRestore()
  })

  it('leaves a rejected study query to callers that ignore it', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForStudies.mockResolvedValue([])
    gcpStub.searchForStudies.mockRejectedValue(httpError(400))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForStudies(
      { queryParams: { StudyID: 'S-1' } },
      { ignoreRejectedQuery: true },
    )
    await settleReports()
    expect(onError).not.toHaveBeenCalled()

    await manager.searchForStudies({ queryParams: { StudyID: 'S-1' } })
    await settleReports()
    const messages = onError.mock.calls.map(([, error]) => error.message)
    expect(messages).toEqual([
      expect.stringMatching(/could not be searched \(HTTP 400\)/),
    ])
    onError.mockRestore()
  })

  it('leaves an unauthorized search to the sign-in handling', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
    })
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    gcpStub.searchForSeries.mockRejectedValue(httpError(403))
    const onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()

    /** The sign-in notice may be shown; the failed-search one is not */
    const messages = onError.mock.calls.map(([, error]) => error.message)
    expect(
      messages.some((message) => /could not be searched/.test(message)),
    ).toBe(false)
    onError.mockRestore()
  })

  it('throws the last error when every store fails a search', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.searchForSeries.mockRejectedValue(new Error('first'))
    secondaryStub.searchForSeries.mockRejectedValue(new Error('second'))

    await expect(
      manager.searchForSeries({
        studyInstanceUID: '1.2.3',
      } as dwc.api.SearchForSeriesOptions),
    ).rejects.toThrow()
  })

  it('gives one stable search client per readable store', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'hidden',
          url: 'https://hidden.test/dicomWeb',
          write: false,
          read: false,
        },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
    })
    const stubs = ['primary', 'hidden', 'gcp'].map(makeStubClient)
    stubManagerClients(manager, stubs)
    stubs[2].searchForSeries.mockResolvedValue([])

    const clients = manager.storeSearchClients()
    await clients[1].searchForSeries({ queryParams: { offset: 100 } })

    expect(clients).toHaveLength(2)
    expect(manager.storeSearchClients()).toEqual(clients)
    expect(manager.storeSearchClients()[0]).toBe(clients[0])
    expect(stubs[2].searchForSeries).toHaveBeenCalledWith({
      queryParams: { offset: 100 },
    })
    expect(stubs[0].searchForSeries).not.toHaveBeenCalled()
  })

  it('does not search a store left without a URL', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'blank', url: '', write: false }],
    })
    const stub = makeStubClient('blank')
    stubManagerClients(manager, [stub])

    await expect(manager.searchForStudies({})).resolves.toEqual([])
    expect(stub.searchForStudies).not.toHaveBeenCalled()
  })

  it('sends nothing to a store left without a URL', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'blank', url: '', write: true },
        { id: 'ann', url: 'https://ann.test/dicomWeb', write: false },
      ],
    })
    const [blank, ann] = ['blank', 'ann'].map(makeStubClient)
    stubManagerClients(manager, [blank, ann])
    ann.retrieveSeriesMetadata.mockResolvedValue([])

    await manager.retrieveSeriesMetadata({
      studyInstanceUID: '1',
      seriesInstanceUID: '2',
    })
    expect(blank.retrieveSeriesMetadata).not.toHaveBeenCalled()
    expect(ann.retrieveSeriesMetadata).toHaveBeenCalledTimes(1)
    expect(manager.storeSearchClients()).toHaveLength(1)
    await expect(
      manager.storeInstances({ datasets: [] } as dwc.api.StoreInstancesOptions),
    ).rejects.toThrow('Store is not writable.')
    expect(blank.storeInstances).not.toHaveBeenCalled()
  })

  it('reads a non-DICOM search answer as no matches', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'spa', url: 'https://spa.test/dicomWeb', write: false }],
    })
    const stub = makeStubClient('spa')
    stubManagerClients(manager, [stub])
    stub.searchForStudies.mockResolvedValue(null)
    stub.searchForSeries.mockResolvedValue(null)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(manager.searchForStudies({})).resolves.toEqual([])
    await expect(manager.searchForSeries({})).resolves.toEqual([])
    await expect(
      manager.storeSearchClients()[0].searchForSeries({}),
    ).resolves.toEqual([])
    /** Reported once for the server, by name */
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/"spa"/))
    warn.mockRestore()
  })

  it('skips stores marked as not readable during searches', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'primary',
          url: 'https://primary.test/dicomWeb',
          write: false,
          read: false,
        },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    secondaryStub.searchForInstances.mockResolvedValue([
      {
        '0020000D': { vr: 'UI', Value: ['1.2.3'] },
        '0020000E': { vr: 'UI', Value: ['1.2.3.B'] },
        '00080018': { vr: 'UI', Value: ['1.2.3.B.1'] },
      },
    ])

    const merged = await manager.searchForInstances({
      studyInstanceUID: '1.2.3',
    } as dwc.api.SearchForInstancesOptions)

    expect(primaryStub.searchForInstances).not.toHaveBeenCalled()
    expect(secondaryStub.searchForInstances).toHaveBeenCalledTimes(1)
    expect(merged.length).toBe(1)
  })
})

describe('DicomWebManager - multi-store retrieve fallback', () => {
  it('returns the primary store result when it succeeds without falling back', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.retrieveInstanceFrames.mockResolvedValue(['frame-from-primary'])

    const frames = await manager.retrieveInstanceFrames({
      studyInstanceUID: '1.2.3',
      seriesInstanceUID: '1.2.3.A',
      sopInstanceUID: '1.2.3.A.1',
      frameNumbers: [1],
    } as dwc.api.RetrieveInstanceFramesOptions)

    expect(primaryStub.retrieveInstanceFrames).toHaveBeenCalledTimes(1)
    expect(secondaryStub.retrieveInstanceFrames).not.toHaveBeenCalled()
    expect(frames).toEqual(['frame-from-primary'])
  })

  it('falls back to the secondary store when the primary store rejects', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.retrieveInstanceFrames.mockRejectedValue(
      Object.assign(new Error('not found'), { status: 404 }),
    )
    secondaryStub.retrieveInstanceFrames.mockResolvedValue([
      'frame-from-secondary',
    ])

    const frames = await manager.retrieveInstanceFrames({
      studyInstanceUID: '1.2.3',
      seriesInstanceUID: '1.2.3.B',
      sopInstanceUID: '1.2.3.B.1',
      frameNumbers: [1],
    } as dwc.api.RetrieveInstanceFramesOptions)

    expect(primaryStub.retrieveInstanceFrames).toHaveBeenCalledTimes(1)
    expect(secondaryStub.retrieveInstanceFrames).toHaveBeenCalledTimes(1)
    expect(frames).toEqual(['frame-from-secondary'])
  })

  it('throws the last error when every store fails', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    primaryStub.retrieveBulkData.mockRejectedValue(new Error('first'))
    secondaryStub.retrieveBulkData.mockRejectedValue(new Error('second'))

    await expect(
      manager.retrieveBulkData({
        BulkDataURI: 'https://example.test/bulkdata/1',
      } as unknown as dwc.api.RetrieveBulkDataOptions),
    ).rejects.toThrow('second')
  })
})

describe('DicomWebManager - storeInstances and headers', () => {
  it('routes storeInstances to the first writable store even when it is the secondary', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: true,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    /** skipcq: JS-W1042 - mockResolvedValue needs its argument */
    secondaryStub.storeInstances.mockResolvedValue(undefined)

    await manager.storeInstances({
      datasets: [],
    } as dwc.api.StoreInstancesOptions)

    expect(primaryStub.storeInstances).not.toHaveBeenCalled()
    expect(secondaryStub.storeInstances).toHaveBeenCalledTimes(1)
  })

  it('rejects storeInstances when no configured store is writable', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    await expect(
      manager.storeInstances({
        datasets: [],
      } as dwc.api.StoreInstancesOptions),
    ).rejects.toThrow('Store is not writable.')
  })

  it('propagates updateHeaders to every wrapped store', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'secondary',
          url: 'https://secondary.test/dicomWeb',
          write: false,
        },
      ],
    })
    manager.setAuthorizationPolicy(allowAllPolicy())

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    manager.updateHeaders({ Authorization: 'Bearer abc' })

    expect(primaryStub.headers.Authorization).toBe('Bearer abc')
    expect(secondaryStub.headers.Authorization).toBe('Bearer abc')
  })

  it('withholds the Authorization header from stores with sendAuthorization: false', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        {
          id: 'open',
          url: 'https://open.test/dicomWeb',
          write: false,
          sendAuthorization: false,
        },
      ],
    })
    /** The primary is in auto mode; approve its origin so it carries the token. */
    manager.setAuthorizationPolicy(allowAllPolicy())

    const primaryStub = makeStubClient('primary')
    const openStub = makeStubClient('open')
    stubManagerClients(manager, [primaryStub, openStub])

    manager.updateHeaders({
      Authorization: 'Bearer abc',
      'X-Custom': 'value',
    })

    expect(primaryStub.headers.Authorization).toBe('Bearer abc')
    expect(openStub.headers.Authorization).toBeUndefined()
    /** Non-credential headers are still propagated to the open store. */
    expect(openStub.headers['X-Custom']).toBe('value')
  })

  it('withholds the token from an unchallenged server until it asks', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'open', url: 'https://open.test/dicomWeb', write: false },
      ],
    })
    manager.setAuthorizationPolicy(consentPolicy(true))

    const openStub = makeStubClient('open')
    stubManagerClients(manager, [openStub])

    manager.updateHeaders({ Authorization: 'Bearer abc' })

    /** Nothing has returned 401, so the server never sees the credential. */
    expect(openStub.headers.Authorization).toBeUndefined()
  })

  it('credentials a store immediately when its origin was already approved', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })
    const policy = allowAllPolicy()
    manager.setAuthorizationPolicy(policy)

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    manager.updateHeaders({ Authorization: 'Bearer abc' })

    expect(policy.isPreAuthorized).toHaveBeenCalledWith('https://gcp.test')
    expect(gcpStub.headers.Authorization).toBe('Bearer abc')
  })
})

describe('DicomWebManager - authorization escalation', () => {
  it('escalates to an authenticated retry after a 401 and returns the result', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })
    const policy = consentPolicy(true)
    manager.setAuthorizationPolicy(policy)

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    const study = { '0020000D': { Value: ['1.2.3'] } }
    gcpStub.searchForStudies
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValueOnce([study])

    const result = await manager.searchForStudies({})

    expect(result).toEqual([study])
    expect(gcpStub.searchForStudies).toHaveBeenCalledTimes(2)
    expect(policy.requestAuthorization).toHaveBeenCalledWith('https://gcp.test')
    expect(gcpStub.headers.Authorization).toBe('Bearer abc')
  })

  it('escalates on 403 as well as 401', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })
    manager.setAuthorizationPolicy(consentPolicy(true))

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    gcpStub.retrieveInstance
      .mockRejectedValueOnce(httpError(403))
      .mockResolvedValueOnce(new ArrayBuffer(0))

    await manager
      .retrieveInstance({} as dwc.api.RetrieveInstanceOptions)
      .catch(() => undefined)

    expect(gcpStub.retrieveInstance).toHaveBeenCalledTimes(2)
    expect(gcpStub.headers.Authorization).toBe('Bearer abc')
  })

  it('never sends the token when consent is refused', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'untrusted',
          url: 'https://untrusted.test/dicomWeb',
          write: false,
        },
      ],
    })
    manager.setAuthorizationPolicy(consentPolicy(false))

    const stub = makeStubClient('untrusted')
    stubManagerClients(manager, [stub])

    stub.searchForStudies.mockRejectedValue(httpError(401))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 401,
    })
    /** One attempt only: no retry, and the credential was never attached. */
    expect(stub.searchForStudies).toHaveBeenCalledTimes(1)
    expect(stub.headers.Authorization).toBeUndefined()
  })

  it('does not escalate a store configured with sendAuthorization: false', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'open',
          url: 'https://open.test/dicomWeb',
          write: false,
          sendAuthorization: false,
        },
      ],
    })
    const policy = consentPolicy(true)
    manager.setAuthorizationPolicy(policy)

    const stub = makeStubClient('open')
    stubManagerClients(manager, [stub])

    stub.searchForStudies.mockRejectedValue(httpError(401))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 401,
    })

    expect(policy.requestAuthorization).not.toHaveBeenCalled()
    expect(stub.headers.Authorization).toBeUndefined()
  })

  it('asks once per origin when concurrent requests are refused together', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })
    const policy = consentPolicy(true)
    manager.setAuthorizationPolicy(policy)

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    gcpStub.searchForStudies.mockRejectedValueOnce(httpError(401))
    gcpStub.searchForSeries.mockRejectedValueOnce(httpError(401))
    gcpStub.searchForInstances.mockRejectedValueOnce(httpError(401))
    gcpStub.searchForStudies.mockResolvedValue([])
    gcpStub.searchForSeries.mockResolvedValue([])
    gcpStub.searchForInstances.mockResolvedValue([])

    await Promise.all([
      manager.searchForStudies({}),
      manager.searchForSeries({}),
      manager.searchForInstances({}),
    ])

    /** Three simultaneous challenges, one consent prompt. */
    expect(policy.requestAuthorization).toHaveBeenCalledTimes(1)
  })

  it('does not route a refused challenge through the DICOMweb error handler', async () => {
    const onError = vi.fn()
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'untrusted',
          url: 'https://untrusted.test/dicomWeb',
          write: false,
        },
      ],
      onError,
    })
    manager.setAuthorizationPolicy(consentPolicy(false))

    const stub = makeStubClient('untrusted')
    stubManagerClients(manager, [stub])

    stub.searchForStudies.mockRejectedValue(httpError(401))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 401,
    })

    /**
     * The app reacts to a 401 here by renewing the session, up to an
     * interactive redirect. Declining to disclose the token must not drag the
     * user through a sign-in that cannot fix anything.
     */
    expect(onError).not.toHaveBeenCalled()
  })

  it('does not re-attempt escalation on later requests once refused', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'untrusted',
          url: 'https://untrusted.test/dicomWeb',
          write: false,
        },
      ],
    })
    const policy = consentPolicy(false)
    manager.setAuthorizationPolicy(policy)

    const stub = makeStubClient('untrusted')
    stubManagerClients(manager, [stub])

    stub.searchForStudies.mockRejectedValue(httpError(401))

    for (let i = 0; i < 3; i++) {
      await expect(manager.searchForStudies({})).rejects.toMatchObject({
        status: 401,
      })
    }

    /** Asked once; the answer stands for the rest of the session. */
    expect(policy.requestAuthorization).toHaveBeenCalledTimes(1)
  })

  it('does not route an unauthorized sendAuthorization: false store through the error handler', async () => {
    const onError = vi.fn()
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'open',
          url: 'https://open.test/dicomWeb',
          write: false,
          sendAuthorization: false,
        },
      ],
      onError,
    })
    manager.setAuthorizationPolicy(consentPolicy(true))

    const stub = makeStubClient('open')
    stubManagerClients(manager, [stub])

    stub.searchForStudies.mockRejectedValue(httpError(401))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 401,
    })

    expect(onError).not.toHaveBeenCalled()
  })

  it('gives every store client request hooks dicomweb-client accepts', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'gcp',
          url: 'https://gcp.test/dicomWeb',
          write: false,
          retry: { retries: 1 },
        },
      ],
    })
    const [{ client }] = (
      manager as unknown as {
        stores: Array<{ client: { requestHooks: Array<() => unknown> } }>
      }
    ).stores
    /**
     * dicomweb-client runs no hook at all unless every one declares
     * (request, metadata), which would leave requests untagged
     */
    expect(client.requestHooks.length).toBeGreaterThan(0)
    for (const hook of client.requestHooks) {
      expect(hook).toHaveLength(2)
    }
  })

  it('keeps a failed probe out of the general error handling', async () => {
    const onError = vi.fn()
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://primary.test/dicomWeb', write: false },
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
      ],
      onError,
    })
    const internals = manager as unknown as {
      stores: Array<{
        client: {
          requestHooks: Array<(request: object, metadata: object) => object>
          errorInterceptor: (error: unknown) => void
        }
      }>
    }
    const realClient = internals.stores[1].client
    /** Send a request as the real client does: hooks, then the interceptor */
    const failWith = (status: number): Promise<never> => {
      const request = {}
      for (const hook of realClient.requestHooks) {
        hook(request, { headers: {} })
      }
      const error = Object.assign(httpError(status), { request })
      realClient.errorInterceptor(error)
      return Promise.reject(error)
    }
    const primaryStub = makeStubClient('primary')
    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [primaryStub, gcpStub])
    primaryStub.searchForSeries.mockResolvedValue([])
    /** The scoped search gets 404, the probe 500 */
    gcpStub.searchForSeries.mockImplementation(() => failWith(404))
    gcpStub.searchForStudies.mockImplementation(() => failWith(500))
    const notify = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(() => undefined)

    await manager.searchForSeries({ studyInstanceUID: '1.2.3' })
    await settleReports()

    /** Only the scoped search reaches the app's handler */
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toMatchObject({ status: 404 })
    expect(notify.mock.calls.map(([, error]) => error.message)).toEqual([
      expect.stringMatching(/could not be searched \(HTTP 404\)/),
    ])
    notify.mockRestore()
  })

  it('resends a request that went out before a sibling won the token', async () => {
    const onError = vi.fn()
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
      onError,
    })
    const policy = consentPolicy(true)
    manager.setAuthorizationPolicy(policy)
    const internals = manager as unknown as {
      stores: Array<{
        client: {
          requestHooks: Array<
            (request: object, metadata: { headers: object }) => object
          >
          errorInterceptor: (error: unknown) => void
        }
      }>
    }
    const realClient = internals.stores[0].client
    /** Tag a request as the real client does when it sends it */
    const sentWith = (headers: object): Error & { status: number } => {
      const request = {}
      for (const hook of realClient.requestHooks) hook(request, { headers })
      return Object.assign(httpError(401), { request })
    }
    const anonymousLate = sentWith({})

    const stub = makeStubClient('gcp')
    stubManagerClients(manager, [stub])
    const study = { '0020000D': { Value: ['1.2.3'] } }
    let releaseLate: (() => void) | undefined
    stub.searchForStudies
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            releaseLate = () => reject(anonymousLate)
          }),
      )
      .mockRejectedValueOnce(sentWith({}))
      .mockResolvedValue([study])

    const late = manager.searchForStudies({})
    const early = manager.searchForStudies({})
    await expect(early).resolves.toEqual([study])

    /** The late 401 is still an anonymous challenge, not an expired token */
    realClient.errorInterceptor(anonymousLate)
    releaseLate?.()
    await expect(late).resolves.toEqual([study])

    expect(policy.requestAuthorization).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
  })

  it('does not escalate a 401 from a store that already sent the token', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'gcp',
          url: 'https://gcp.test/dicomWeb',
          write: false,
          sendAuthorization: true,
        },
      ],
    })
    const policy = allowAllPolicy()
    manager.setAuthorizationPolicy(policy)

    const stub = makeStubClient('gcp')
    stubManagerClients(manager, [stub])
    manager.updateHeaders({ Authorization: 'Bearer stale' })

    stub.searchForStudies.mockRejectedValue(httpError(401))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 401,
    })

    /**
     * The credential was sent and rejected, so this is an expired session, not
     * a withheld token. Escalation cannot help, and the error is left to the
     * normal handler to drive re-authentication.
     */
    expect(stub.searchForStudies).toHaveBeenCalledTimes(1)
    expect(policy.requestAuthorization).not.toHaveBeenCalled()
  })

  it('credentials sibling stores on the same origin without refusing each first', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://gcp.test/a/dicomWeb', write: false },
        { id: 'secondary', url: 'https://gcp.test/b/dicomWeb', write: false },
      ],
    })
    manager.setAuthorizationPolicy(recordingPolicy())

    const primaryStub = makeStubClient('primary')
    const secondaryStub = makeStubClient('secondary')
    stubManagerClients(manager, [primaryStub, secondaryStub])

    /** Only the primary is challenged. */
    primaryStub.searchForStudies
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValue([])
    secondaryStub.searchForStudies.mockResolvedValue([])

    await manager.searchForStudies({})

    expect(primaryStub.headers.Authorization).toBe('Bearer abc')
    /** Same origin, same grant: no need to be refused once on its own account. */
    expect(secondaryStub.headers.Authorization).toBe('Bearer abc')
  })

  it('does not spread a grant to a store on a different origin', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false },
        { id: 'other', url: 'https://other.test/dicomWeb', write: false },
      ],
    })
    manager.setAuthorizationPolicy(recordingPolicy())

    const gcpStub = makeStubClient('gcp')
    const otherStub = makeStubClient('other')
    stubManagerClients(manager, [gcpStub, otherStub])

    gcpStub.searchForStudies
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValue([])
    otherStub.searchForStudies.mockResolvedValue([])

    await manager.searchForStudies({})

    expect(gcpStub.headers.Authorization).toBe('Bearer abc')
    /** Consent is per origin; this one was never approved. */
    expect(otherStub.headers.Authorization).toBeUndefined()
  })

  it('does not spread a grant to a sendAuthorization: false store on the same origin', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        { id: 'primary', url: 'https://gcp.test/a/dicomWeb', write: false },
        {
          id: 'open',
          url: 'https://gcp.test/b/dicomWeb',
          write: false,
          sendAuthorization: false,
        },
      ],
    })
    manager.setAuthorizationPolicy(recordingPolicy())

    const primaryStub = makeStubClient('primary')
    const openStub = makeStubClient('open')
    stubManagerClients(manager, [primaryStub, openStub])

    primaryStub.searchForStudies
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValue([])
    openStub.searchForStudies.mockResolvedValue([])

    await manager.searchForStudies({})

    expect(primaryStub.headers.Authorization).toBe('Bearer abc')
    /** An explicit operator override outranks a grant for the same origin. */
    expect(openStub.headers.Authorization).toBeUndefined()
  })

  it('does not retry a 404, which is not an authorization challenge', async () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })
    const policy = consentPolicy(true)
    manager.setAuthorizationPolicy(policy)

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    gcpStub.searchForStudies.mockRejectedValue(httpError(404))

    await expect(manager.searchForStudies({})).rejects.toMatchObject({
      status: 404,
    })

    expect(gcpStub.searchForStudies).toHaveBeenCalledTimes(1)
    expect(policy.requestAuthorization).not.toHaveBeenCalled()
  })

  it('leaves a store permanently anonymous when no policy is installed', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    manager.updateHeaders({ Authorization: 'Bearer abc' })

    expect(gcpStub.headers.Authorization).toBeUndefined()
  })

  it('reapplies the current token to stores approved after the fact', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [{ id: 'gcp', url: 'https://gcp.test/dicomWeb', write: false }],
    })

    const gcpStub = makeStubClient('gcp')
    stubManagerClients(manager, [gcpStub])

    /** Token arrives before the policy is installed. */
    manager.updateHeaders({ Authorization: 'Bearer abc' })
    expect(gcpStub.headers.Authorization).toBeUndefined()

    manager.setAuthorizationPolicy(allowAllPolicy())
    expect(gcpStub.headers.Authorization).toBe('Bearer abc')
  })

  it('matches the Authorization header case-insensitively when withholding it', () => {
    const manager = new DicomWebManager({
      baseUri,
      settings: [
        {
          id: 'open',
          url: 'https://open.test/dicomWeb',
          write: false,
          sendAuthorization: false,
        },
      ],
    })

    const openStub = makeStubClient('open')
    stubManagerClients(manager, [openStub])

    manager.updateHeaders({ authorization: 'Bearer abc' })

    expect(openStub.headers.authorization).toBeUndefined()
  })
})
