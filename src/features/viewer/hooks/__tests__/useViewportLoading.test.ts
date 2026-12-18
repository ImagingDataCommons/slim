import { renderHook, act as rtlAct } from '@testing-library/react'

import { StorageClasses } from '../../../../data/uids'
import { resetFakeDmv } from '../../testing/fakeDmv'
import { createTestSession } from '../../testing/fixtures'
import { OVERLAY_KINDS, type OverlayKind } from '../../utils/overlayLoading'
import { useViewportLoading } from '../useViewportLoading'

vi.mock('dicom-microscopy-viewer', async () => {
  const actual = await vi.importActual<typeof import('../../testing/fakeDmv')>(
    '../../testing/fakeDmv',
  )
  return actual.fakeDmvModule
})
vi.mock('../../../../utils/logger')

/** Volume image of createTestSlide(); its label image ends in `.2` */
const VOLUME_UID = '2.25.900000000000000000000000000000000000002.1'

const frame = (frameNumber: number, sopInstanceUID = VOLUME_UID) => ({
  studyInstanceUID: 'study',
  seriesInstanceUID: 'series',
  sopInstanceUID,
  sopClassUID: StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE,
  frameNumber,
  channelIdentifier: '1',
})

const ALL_KINDS: ReadonlySet<OverlayKind> = new Set(OVERLAY_KINDS)

/** Animation frames requested and not yet run, by id */
const frames = new Map<number, FrameRequestCallback>()
let lastFrameId = 0
function runFrames(): void {
  while (frames.size > 0) {
    const callbacks = [...frames.values()]
    frames.clear()
    for (const callback of callbacks) callback(0)
  }
}

/**
 * Overlay events apply on the next animation frame. This act runs the
 * frames its callback requested, so each step sees their result.
 */
const act = ((callback: () => unknown) =>
  rtlAct(() => {
    const value = callback()
    if (value instanceof Promise) return value.then(runFrames)
    runFrames()
    return value
  })) as typeof rtlAct

beforeEach(() => {
  resetFakeDmv()
  frames.clear()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    lastFrameId += 1
    frames.set(lastFrameId, callback)
    return lastFrameId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useViewportLoading', () => {
  it('waits for the first image until all requested frames settle', () => {
    const { session, access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    expect(result.current).toMatchObject({
      isLoading: false,
      isWaitingForFirstImage: true,
    })

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started(null)
      handlers.dicommicroscopyviewer_frame_loading_started(frame(1))
      handlers.dicommicroscopyviewer_frame_loading_started(frame(2))
      handlers.dicommicroscopyviewer_frame_loading_ended({
        ...frame(1),
        pixelArray: new Uint8Array([1, 2]),
      })
    })
    expect(result.current).toMatchObject({
      isLoading: true,
      isWaitingForFirstImage: true,
    })
    expect([...session.loadingFrames]).toEqual([`${VOLUME_UID}-2`])

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        frame(2),
      )
    })
    expect(result.current).toMatchObject({
      isLoading: false,
      isWaitingForFirstImage: false,
    })
    /** Color slides have no per-channel windows to derive */
    expect(session.pixelStatistics.size).toBe(0)
  })

  it('ignores frames of the label viewer and study thumbnails', () => {
    const { session, access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_frame_loading_started(frame(1))
      handlers.dicommicroscopyviewer_frame_loading_started(
        frame(1, 'thumbnail-of-another-slide'),
      )
      handlers.dicommicroscopyviewer_frame_loading_ended({
        ...frame(1, '2.25.900000000000000000000000000000000000002.2'),
        pixelArray: new Uint8Array([1, 2]),
      })
    })

    expect([...session.loadingFrames]).toEqual([`${VOLUME_UID}-1`])
    expect(result.current.isWaitingForFirstImage).toBe(true)
  })

  it('stops waiting when loading fails and waits again after a reset', () => {
    const { session, access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_loading_error(null)
    })
    expect(result.current.isWaitingForFirstImage).toBe(false)

    act(() => {
      result.current.reset(session)
    })
    expect(result.current.isWaitingForFirstImage).toBe(true)
  })

  it('keeps "Updating colors" from an ICC toggle until the swap is drawn', async () => {
    const { session, access } = createTestSession()
    const map = session.volumeViewer.getMap()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    let finishSwap: () => void = () => {}
    const swap = new Promise<void>((resolve) => {
      finishSwap = resolve
    })
    act(() => {
      result.current.reset(session)
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started(
        frame(1),
      )
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        frame(1),
      )
      result.current.colorProfileToggled(swap)
    })
    expect(result.current.isUpdatingColors).toBe(true)
    expect(result.current.statusLabel).toBe('Updating colors')

    await act(async () => {
      finishSwap()
      await swap
    })
    const onRenderComplete = vi
      .mocked(map.on)
      .mock.calls.findLast(
        ([type]) => String(type) === 'rendercomplete',
      )?.[1] as (() => void) | undefined
    act(() => {
      onRenderComplete?.()
    })
    expect(result.current.isUpdatingColors).toBe(false)
    expect(result.current.statusLabel).toBeUndefined()
  })

  it('ignores the swap of an earlier toggle that settles late', async () => {
    const { session, access } = createTestSession()
    const map = session.volumeViewer.getMap()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    let finishFirstSwap: () => void = () => {}
    const firstSwap = new Promise<void>((resolve) => {
      finishFirstSwap = resolve
    })
    const secondSwap = new Promise<void>(() => {})
    act(() => {
      result.current.reset(session)
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started(
        frame(1),
      )
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        frame(1),
      )
      result.current.colorProfileToggled(firstSwap)
      /** Another slide, then a new toggle before the first swap settles */
      result.current.reset(session)
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started(
        frame(1),
      )
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        frame(1),
      )
      result.current.colorProfileToggled(secondSwap)
    })
    const renderListeners = (): number =>
      vi
        .mocked(map.on)
        .mock.calls.filter(([type]) => String(type) === 'rendercomplete').length
    const listenersBefore = renderListeners()

    await act(async () => {
      finishFirstSwap()
      await firstSwap
    })
    /** Still waiting for the second swap: no redraw was awaited yet */
    expect(renderListeners()).toBe(listenersBefore)
    expect(result.current.isUpdatingColors).toBe(true)
  })

  it('announces the color profile until the map has drawn the corrected tiles', () => {
    const { session, access } = createTestSession()
    /** A color slide whose image carries an ICC profile */
    Object.assign(session.slide, { areVolumeImagesMonochrome: false })
    Object.assign(session.slide.volumeImages[0], {
      OpticalPathSequence: [{ ICCProfile: 'profile' }],
    })
    const map = session.volumeViewer.getMap()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    const handlers = () => result.current.dmvHandlers
    act(() => {
      result.current.reset(session)
      handlers().dicommicroscopyviewer_frame_loading_started(frame(1))
      handlers().dicommicroscopyviewer_frame_loading_ended(frame(1))
    })
    expect(result.current.statusLabel).toBe('Applying color profile')

    vi.spyOn(session.volumeViewer, 'getICCProfiles').mockReturnValue([{}])
    act(() => {
      handlers().dicommicroscopyviewer_frame_loading_started(frame(2))
      handlers().dicommicroscopyviewer_frame_loading_ended(frame(2))
    })
    /** Loaded, but decoded, corrected and drawn only later */
    expect(result.current.statusLabel).toBe('Applying color profile')
    /** A frame is requested so an already finished map reports again */
    expect(map.render).toHaveBeenCalled()

    const onRenderComplete = vi
      .mocked(map.on)
      .mock.calls.find(([type]) => String(type) === 'rendercomplete')?.[1] as
      | (() => void)
      | undefined
    act(() => {
      onRenderComplete?.()
    })
    expect(result.current.statusLabel).toBeUndefined()
  })

  it('announces segment frames at the bottom while they load', () => {
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    const segFrame = (frameNumber: number) => ({
      ...frame(frameNumber, 'seg-instance'),
      sopClassUID: StorageClasses.LABELMAP_SEGMENTATION,
    })

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_frame_loading_started(segFrame(1))
      handlers.dicommicroscopyviewer_frame_loading_started(segFrame(2))
      handlers.dicommicroscopyviewer_frame_loading_ended(segFrame(1))
    })
    expect(result.current.isLoadingOverlays).toBe(true)
    expect(result.current.overlayStatus).toEqual({
      label: 'Loading segments',
      progress: '1 of 2 frames',
    })
    /** Overlay frames do not hold the slide's own loading state */
    expect(result.current.isLoading).toBe(false)

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        segFrame(2),
      )
    })
    expect(result.current.isLoadingOverlays).toBe(false)
    expect(result.current.overlayStatus).toBeUndefined()
  })

  it('names overlays of several kinds together, and bulk annotations', () => {
    const { session, access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started(null)
    })
    expect(result.current.overlayStatus?.label).toBe('Loading annotations')

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started({
        ...frame(1, 'pm-instance'),
        sopClassUID: StorageClasses.PARAMETRIC_MAP,
      })
    })
    expect(result.current.overlayStatus?.label).toBe('Loading overlays')

    /** A new slide drops what the previous one was loading */
    act(() => {
      result.current.reset(session)
    })
    expect(result.current.overlayStatus).toBeUndefined()
  })

  it('settles a bulk annotation load only with its own source', () => {
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    const groupA = { target: { group: 'A' } }
    const groupB = { target: { group: 'B' } }

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started(groupA)
      handlers.dicommicroscopyviewer_loading_started(groupB)
      /** B ends first, and an end from a source that started nothing */
      handlers.dicommicroscopyviewer_loading_ended(groupB)
      handlers.dicommicroscopyviewer_loading_ended({ target: { group: 'C' } })
    })
    expect(result.current.overlayStatus?.label).toBe('Loading annotations')

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_loading_ended(groupA)
    })
    expect(result.current.isLoadingOverlays).toBe(false)
  })

  it('settles a failed bulk annotation load, not one still loading', () => {
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    const groupA = { target: { group: 'A' } }
    const groupB = { target: { group: 'B' } }

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started(groupA)
      handlers.dicommicroscopyviewer_loading_started(groupB)
      /** B fails; the error does not say which group it was */
      handlers.dicommicroscopyviewer_loading_error(null)
    })
    /** A is still loading */
    expect(result.current.overlayStatus?.label).toBe('Loading annotations')

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_loading_ended(groupA)
    })
    /** Only the failed load was left, so it is settled too */
    expect(result.current.isLoadingOverlays).toBe(false)
  })

  it('counts the errors DMV sends for one failed group as one', () => {
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    const groupA = { target: { group: 'A' } }
    const groupB = { target: { group: 'B' } }

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started(groupA)
      handlers.dicommicroscopyviewer_loading_started(groupB)
      /** B's coordinates and index list both fail, in the same task */
      handlers.dicommicroscopyviewer_loading_error(null)
      handlers.dicommicroscopyviewer_loading_error(null)
    })
    /** A is still loading */
    expect(result.current.overlayStatus?.label).toBe('Loading annotations')

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_loading_ended(groupA)
    })
    expect(result.current.isLoadingOverlays).toBe(false)
  })

  it('applies overlay events once per animation frame', () => {
    const { access } = createTestSession()
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useViewportLoading(access.sessionRef, ALL_KINDS)
    })
    const segFrame = (frameNumber: number) => ({
      ...frame(frameNumber, 'seg-instance'),
      sopClassUID: StorageClasses.LABELMAP_SEGMENTATION,
    })

    const before = renders
    rtlAct(() => {
      const handlers = result.current.dmvHandlers
      for (let i = 1; i <= 50; i++) {
        handlers.dicommicroscopyviewer_frame_loading_started(segFrame(i))
      }
    })
    /** Nothing applied before the frame */
    expect(result.current.isLoadingOverlays).toBe(false)
    expect(renders).toBe(before)

    rtlAct(() => {
      runFrames()
    })
    expect(result.current.overlayStatus).toEqual({
      label: 'Loading segments',
      progress: '0 of 50 frames',
    })
    expect(renders).toBe(before + 1)
  })

  it('cancels its queued frame on unmount', () => {
    const { access } = createTestSession()
    const { result, unmount } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )
    rtlAct(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started({
        ...frame(1, 'seg-instance'),
        sopClassUID: StorageClasses.SEGMENTATION,
      })
    })
    expect(frames.size).toBe(1)
    unmount()
    expect(frames.size).toBe(0)
  })

  it('drops queued overlay events on a reset', () => {
    const { session, access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    rtlAct(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started({
        ...frame(1, 'seg-instance'),
        sopClassUID: StorageClasses.SEGMENTATION,
      })
      result.current.reset(session)
    })
    act(() => {
      runFrames()
    })
    expect(result.current.isLoadingOverlays).toBe(false)
  })

  it('does not wait for overlays that are hidden', () => {
    const { access } = createTestSession()
    const { result, rerender } = renderHook(
      ({ shown }: { shown: ReadonlySet<OverlayKind> }) =>
        useViewportLoading(access.sessionRef, shown),
      { initialProps: { shown: new Set<OverlayKind>(['segments']) } },
    )

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started({
        ...frame(1, 'seg-instance'),
        sopClassUID: StorageClasses.LABELMAP_SEGMENTATION,
      })
    })
    expect(result.current.isLoadingOverlays).toBe(true)

    /** Hide all: the frame keeps loading, but the pill goes */
    rerender({ shown: new Set<OverlayKind>() })
    expect(result.current.isLoadingOverlays).toBe(false)
    expect(result.current.overlayStatus).toBeUndefined()
  })

  it('settles the only bulk annotation load when it fails', () => {
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    act(() => {
      const handlers = result.current.dmvHandlers
      handlers.dicommicroscopyviewer_loading_started({ target: {} })
      handlers.dicommicroscopyviewer_loading_error(null)
    })
    expect(result.current.isLoadingOverlays).toBe(false)
  })

  it('stops announcing overlay loads that never report their end', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { access } = createTestSession()
    const { result } = renderHook(() =>
      useViewportLoading(access.sessionRef, ALL_KINDS),
    )

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started({
        ...frame(1, 'seg-instance'),
        sopClassUID: StorageClasses.SEGMENTATION,
      })
    })
    expect(result.current.isLoadingOverlays).toBe(true)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(result.current.isLoadingOverlays).toBe(false)
    vi.useRealTimers()
  })

  it('ignores frame events without a session', () => {
    const { result } = renderHook(() =>
      useViewportLoading({ current: undefined }, ALL_KINDS),
    )

    act(() => {
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_started(
        frame(1),
      )
      result.current.dmvHandlers.dicommicroscopyviewer_frame_loading_ended(
        frame(1),
      )
    })

    expect(result.current.isWaitingForFirstImage).toBe(true)
  })
})
