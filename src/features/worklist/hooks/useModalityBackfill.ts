/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'
import { useEffect, useRef, useState } from 'react'

import type DicomWebManager from '../../../DicomWebManager'
import { mapWithConcurrency } from '../../../utils/mapWithConcurrency'
import { modalitiesNeedBackfill } from '../utils/filters'
import { extractModalitiesFromSeries } from '../utils/studyQuery'

const SERIES_REQUEST_CONCURRENCY = 6

/** Batches answers that arrive close together into one render */
const BACKFILL_FLUSH_MS = 100

const NO_MODALITIES: ReadonlyMap<string, string[]> = new Map()

/**
 * Modalities of the study's series, or undefined when the query failed or
 * was aborted
 */
async function collectModalitiesFromSeries(
  client: DicomWebManager,
  studyInstanceUID: string,
  signal: AbortSignal,
): Promise<string[] | undefined> {
  try {
    const seriesList = await client.searchForSeries({
      studyInstanceUID,
      request: { signal },
    })
    return extractModalitiesFromSeries(seriesList ?? [])
  } catch {
    return undefined
  }
}

interface Backfill {
  client: DicomWebManager | undefined
  modalitiesByUid: ReadonlyMap<string, string[]>
}

/**
 * Modalities read from the series of the given studies when their QIDO
 * result lacked ModalitiesInStudy (IDC never returns it). Costs one series
 * query per study, so callers pass only the rows on screen; answers are kept
 * per server, so revisiting a page sends nothing.
 */
export function useModalityBackfill(
  client: DicomWebManager | undefined,
  studies: readonly dmv.metadata.Study[],
): ReadonlyMap<string, string[]> {
  const [backfill, setBackfill] = useState<Backfill>({
    client,
    modalitiesByUid: NO_MODALITIES,
  })
  const modalitiesByUid =
    backfill.client === client ? backfill.modalitiesByUid : NO_MODALITIES

  /**
   * Studies already asked about on `client`, including those still in
   * flight, and the controller that aborts the ones in flight
   */
  const requested = useRef<{
    client: DicomWebManager | undefined
    uids: Set<string>
    controller: AbortController
  }>({ client, uids: new Set(), controller: new AbortController() })

  /** Pending batch flushes, cancelled on unmount along with the requests */
  const flushTimers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const timers = flushTimers.current
    return () => {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
      requested.current.controller.abort()
      requested.current = {
        client: undefined,
        uids: new Set(),
        controller: new AbortController(),
      }
    }
  }, [])

  const missingKey =
    client === undefined
      ? ''
      : studies
          .filter(
            (study) =>
              modalitiesNeedBackfill(study) &&
              !modalitiesByUid.has(study.StudyInstanceUID),
          )
          .map((study) => study.StudyInstanceUID)
          .join('|')

  useEffect(() => {
    /** A server switch also aborts the requests still in flight */
    if (requested.current.client !== client) {
      requested.current.controller.abort()
      requested.current = {
        client,
        uids: new Set(),
        controller: new AbortController(),
      }
    }
    if (client === undefined || missingKey === '') return
    const asked = requested.current
    const uids = missingKey.split('|').filter((uid) => !asked.uids.has(uid))
    if (uids.length === 0) return
    for (const uid of uids) asked.uids.add(uid)

    /** A server switch drops the remaining requests; a page change keeps them */
    const isCurrent = (): boolean => requested.current === asked
    /**
     * Answers are committed as they arrive, a short batch at a time, so the
     * column fills in progressively and one slow study does not hold back
     * the others.
     */
    let pending: Array<{ uid: string; modalities: string[] }> = []
    let isFlushScheduled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = (): void => {
      isFlushScheduled = false
      if (timer !== undefined) flushTimers.current.delete(timer)
      if (!isCurrent() || pending.length === 0) return
      const results = pending
      pending = []
      setBackfill((previous) => {
        const merged = new Map(
          previous.client === client ? previous.modalitiesByUid : [],
        )
        for (const { uid, modalities } of results) merged.set(uid, modalities)
        return { client, modalitiesByUid: merged }
      })
    }
    mapWithConcurrency(uids, SERIES_REQUEST_CONCURRENCY, async (uid) => {
      if (!isCurrent()) return
      const modalities = await collectModalitiesFromSeries(
        client,
        uid,
        asked.controller.signal,
      )
      if (modalities === undefined) {
        /** Not remembered, so the study is asked again on the next change */
        asked.uids.delete(uid)
        return
      }
      pending.push({ uid, modalities })
      if (!isFlushScheduled) {
        isFlushScheduled = true
        timer = setTimeout(flush, BACKFILL_FLUSH_MS)
        flushTimers.current.add(timer)
      }
    }).catch(() => undefined)
  }, [client, missingKey])

  return modalitiesByUid
}
