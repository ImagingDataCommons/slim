import React from 'react'
import { BrowserRouter } from 'react-router-dom'
import { act, cleanup, render, waitFor } from '@testing-library/react'
// skipcq: JS-C1003
import * as dwc from 'dicomweb-client'

import DicomWebManager from '../../DicomWebManager'
import Worklist from '../Worklist'

beforeAll(() => {})

afterAll(() => {
  jest.restoreAllMocks()
})

afterEach(cleanup)

describe('Worklist', () => {
  const serverSettings = {
    id: 'mock',
    path: '/dicomweb',
    write: false
  }
  const manager = new DicomWebManager({
    baseUri: 'http://mockserver.org',
    settings: [serverSettings]
  })
  const clientMapping = {
    '1.2.840.10008.5.1.4.1.1.77.1.6': manager
  }

  const searchResults = [
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.1'] },
      '00200010': { vr: 'SH', Value: ['study1'] },
      '00080050': { vr: 'SH', Value: ['accession1'] },
      '00080020': { vr: 'DA', Value: ['20210101'] },
      '00080030': { vr: 'TM', Value: ['081025'] },
      '00100010': { vr: 'PN', Value: [{ Alphabetic: 'first^patient' }] },
      '00100020': { vr: 'LO', Value: ['patient1'] },
      '00100040': { vr: 'CS', Value: ['F'] },
      '00100030': { vr: 'DA' },
      '00201206': { vr: 'IS', Value: [1] },
      '00201208': { vr: 'IS', Value: [2] },
      '00080061': { vr: 'CS', Value: ['SM', 'SR'] }
    },
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.2'] },
      '00200010': { vr: 'SH', Value: ['study2'] },
      '00080050': { vr: 'SH', Value: ['accession2'] },
      '00080020': { vr: 'DA', Value: ['20210128'] },
      '00080030': { vr: 'TM', Value: ['040032'] },
      '00100010': { vr: 'PN', Value: [{ Alphabetic: 'second^patient' }] },
      '00100020': { vr: 'LO', Value: ['patient2'] },
      '00100040': { vr: 'CS', Value: ['M'] },
      '00100030': { vr: 'DA' },
      '00201206': { vr: 'IS', Value: [1] },
      '00201208': { vr: 'IS', Value: [1] },
      '00080061': { vr: 'CS', Value: ['SM'] }
    },
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.3'] },
      '00200010': { vr: 'SH', Value: ['study3'] },
      '00080050': { vr: 'SH', Value: ['accession3'] },
      '00080020': { vr: 'DA', Value: ['20210200'] },
      '00080030': { vr: 'TM', Value: ['120815'] },
      '00100010': { vr: 'PN', Value: [{ Alphabetic: 'second^patient' }] },
      '00100020': { vr: 'LO', Value: ['patient2'] },
      '00100040': { vr: 'CS', Value: ['M'] },
      '00100030': { vr: 'DA' },
      '00201206': { vr: 'IS', Value: [1] },
      '00201208': { vr: 'IS', Value: [2] },
      '00080061': { vr: 'CS', Value: ['CT'] }
    },
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.4'] },
      '00200010': { vr: 'SH', Value: ['study4'] },
      '00080050': { vr: 'SH', Value: ['accession4'] },
      '00080020': { vr: 'DA', Value: ['20210301'] },
      '00080030': { vr: 'TM', Value: ['100000'] },
      '00100010': { vr: 'PN', Value: [{ Alphabetic: 'fourth^patient' }] },
      '00100020': { vr: 'LO', Value: ['patient4'] },
      '00100040': { vr: 'CS', Value: ['F'] },
      '00100030': { vr: 'DA' },
      '00201206': { vr: 'IS', Value: [1] },
      '00201208': { vr: 'IS', Value: [1] }
    }
  ]

  const seriesForBackfillStudy = [
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.4'] },
      '0020000E': { vr: 'UI', Value: ['1.2.4.1'] },
      '00080060': { vr: 'CS', Value: ['OT'] }
    },
    {
      '0020000D': { vr: 'UI', Value: ['1.2.3.4'] },
      '0020000E': { vr: 'UI', Value: ['1.2.4.2'] },
      '00080060': { vr: 'CS', Value: ['SR'] }
    }
  ]

  manager.searchForStudies = async (
    _options: dwc.api.SearchForStudiesOptions
  ): Promise<dwc.api.Study[]> => {
    return await Promise.resolve(searchResults as dwc.api.Study[])
  }

  manager.searchForSeries = async (): Promise<dwc.api.Series[]> => {
    return await Promise.resolve(
      seriesForBackfillStudy as unknown as dwc.api.Series[],
    )
  }

  it('should populate one row for each available study', async () => {
    const { queryAllByRole } = render(
      <BrowserRouter>
        <Worklist clients={clientMapping} />
      </BrowserRouter>
    )

    await waitFor(() => {
      const rows = queryAllByRole('row')
      // Table has 1 header row + one body row per study; searchResults has 4 studies
      expect(rows.length).toBe(5)
    })
  })

  it('synthesizes ModalitiesInStudy from series when study omits (0008,0061)', async () => {
    const { getByText } = render(
      <BrowserRouter>
        <Worklist clients={clientMapping} />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(getByText('OT, SR')).toBeTruthy()
    })
  })
})

describe('Worklist Modalities in Study backfill', () => {
  /** Studies without (0008,0061), more than one page of 20 */
  const studies = Array.from({ length: 30 }, (_, i) => ({
    '0020000D': { vr: 'UI', Value: [`1.2.5.${i + 1}`] },
    '00200010': { vr: 'SH', Value: [`study${i + 1}`] },
    '00100020': { vr: 'LO', Value: [`patient${i + 1}`] }
  }))

  const createManager = (): {
    clients: { [key: string]: DicomWebManager }
    calls: Array<{ uid: string, signal?: AbortSignal }>
    maxInFlight: () => number
    resolveAll: () => void
  } => {
    const manager = new DicomWebManager({
      baseUri: 'http://mockserver.org',
      settings: [{ id: 'mock', path: '/dicomweb', write: false }]
    })
    const calls: Array<{ uid: string, signal?: AbortSignal }> = []
    const pending: Array<() => void> = []
    let inFlight = 0
    let maxInFlight = 0
    manager.searchForStudies = async (): Promise<dwc.api.Study[]> =>
      await Promise.resolve(studies as unknown as dwc.api.Study[])
    manager.searchForSeries = async (
      options: dwc.api.SearchForSeriesOptions
    ): Promise<dwc.api.Series[]> => {
      const uid = options.studyInstanceUID ?? ''
      calls.push({ uid, signal: options.request?.signal })
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      return await new Promise((resolve) => {
        pending.push(() => {
          inFlight -= 1
          resolve([
            {
              '0020000D': { vr: 'UI', Value: [uid] },
              '0020000E': { vr: 'UI', Value: [`${uid}.1`] },
              '00080060': { vr: 'CS', Value: ['SM'] }
            }
          ] as unknown as dwc.api.Series[])
        })
      })
    }
    return {
      clients: { '1.2.840.10008.5.1.4.1.1.77.1.6': manager },
      calls,
      maxInFlight: () => maxInFlight,
      resolveAll: () => {
        while (pending.length > 0) {
          pending.shift()?.()
        }
      }
    }
  }

  it('queries only the studies shown, a few at a time', async () => {
    const mock = createManager()
    const { getAllByText } = render(
      <BrowserRouter>
        <Worklist clients={mock.clients} />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(mock.calls.length).toBe(4)
    })
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        mock.resolveAll()
        await Promise.resolve()
      })
    }

    await waitFor(() => {
      expect(getAllByText('SM').length).toBe(20)
    })
    expect(mock.calls.length).toBe(20)
    expect(mock.maxInFlight()).toBe(4)
    expect(new Set(mock.calls.map((c) => c.uid))).toEqual(
      new Set(studies.slice(0, 20).map((s) => s['0020000D'].Value[0]))
    )
  })

  it('aborts the queries in flight on unmount', async () => {
    const mock = createManager()
    const { unmount } = render(
      <BrowserRouter>
        <Worklist clients={mock.clients} />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(mock.calls.length).toBe(4)
    })
    expect(mock.calls.every((c) => c.signal?.aborted === false)).toBe(true)

    unmount()

    expect(mock.calls.every((c) => c.signal?.aborted === true)).toBe(true)
    await act(async () => {
      mock.resolveAll()
      await Promise.resolve()
    })
    expect(mock.calls.length).toBe(4)
  })
})
