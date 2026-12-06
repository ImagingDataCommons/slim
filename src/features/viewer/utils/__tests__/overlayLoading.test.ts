import {
  INITIAL_OVERLAY_LOADING,
  OVERLAY_KINDS,
  type OverlayLoadingAction,
  overlayLoadingReducer,
  overlayStatus,
} from '../overlayLoading'

const run = (actions: OverlayLoadingAction[]) =>
  actions.reduce(
    (state, action) => overlayLoadingReducer(state, action),
    INITIAL_OVERLAY_LOADING,
  )

const shownAll = new Set(OVERLAY_KINDS)

describe('overlayLoadingReducer', () => {
  it('counts the frames of a burst until all have settled', () => {
    const state = run([
      { type: 'started', key: 'a', kind: 'segments' },
      { type: 'started', key: 'b', kind: 'segments' },
      { type: 'started', key: 'c', kind: 'segments' },
      { type: 'settled', key: 'a' },
    ])
    expect(overlayStatus(state, shownAll)).toEqual({
      label: 'Loading segments',
      progress: '1 of 3 frames',
    })
    const done = run([
      { type: 'started', key: 'a', kind: 'segments' },
      { type: 'settled', key: 'a' },
    ])
    expect(done).toBe(INITIAL_OVERLAY_LOADING)
    expect(overlayStatus(done, shownAll)).toBeUndefined()
  })

  it('counts a frame that several segments load once', () => {
    /** Two segments load f1, one loads f2 */
    const state = run([
      { type: 'started', key: 'f1', kind: 'segments' },
      { type: 'started', key: 'f1', kind: 'segments' },
      { type: 'started', key: 'f2', kind: 'segments' },
      { type: 'settled', key: 'f1' },
    ])
    expect(overlayStatus(state, shownAll)).toEqual({
      label: 'Loading segments',
      progress: '0 of 2 frames',
    })
    const f1Done = overlayLoadingReducer(state, { type: 'settled', key: 'f1' })
    expect(overlayStatus(f1Done, shownAll)?.progress).toBe('1 of 2 frames')
    expect(overlayLoadingReducer(f1Done, { type: 'settled', key: 'f2' })).toBe(
      INITIAL_OVERLAY_LOADING,
    )
  })

  it('keeps its state for unknown events', () => {
    const state = run([{ type: 'started', key: 'a', kind: 'maps' }])
    expect(overlayLoadingReducer(state, { type: 'settled', key: 'z' })).toBe(
      state,
    )
    expect(
      overlayLoadingReducer(INITIAL_OVERLAY_LOADING, { type: 'reset' }),
    ).toBe(INITIAL_OVERLAY_LOADING)
  })

  it('shows no frame count for a single frame or for annotations', () => {
    expect(
      overlayStatus(
        run([{ type: 'started', key: 'a', kind: 'maps' }]),
        shownAll,
      ),
    ).toEqual({ label: 'Loading parametric maps', progress: undefined })
    expect(
      overlayStatus(
        run([
          { type: 'started', key: 'x', kind: 'annotations' },
          { type: 'started', key: 'y', kind: 'annotations' },
        ]),
        shownAll,
      ),
    ).toEqual({ label: 'Loading annotations', progress: undefined })
  })

  it('waits only for the kinds shown, with their own frame counts', () => {
    const state = run([
      { type: 'started', key: 's1', kind: 'segments' },
      { type: 'started', key: 's2', kind: 'segments' },
      { type: 'started', key: 'm1', kind: 'maps' },
      { type: 'started', key: 'm2', kind: 'maps' },
      { type: 'started', key: 'm3', kind: 'maps' },
      { type: 'settled', key: 'm1' },
    ])
    expect(overlayStatus(state, new Set(['maps']))).toEqual({
      label: 'Loading parametric maps',
      progress: '1 of 3 frames',
    })
    /** Hidden segments still loading no longer hold the pill up */
    expect(overlayStatus(state, new Set(['annotations']))).toBeUndefined()
    expect(overlayStatus(state, new Set())).toBeUndefined()
  })

  it('counts a kind again from zero once it went idle', () => {
    const state = run([
      { type: 'started', key: 'm1', kind: 'maps' },
      { type: 'started', key: 's1', kind: 'segments' },
      { type: 'settled', key: 's1' },
      { type: 'started', key: 's2', kind: 'segments' },
      { type: 'started', key: 's3', kind: 'segments' },
    ])
    expect(overlayStatus(state, new Set(['segments']))).toEqual({
      label: 'Loading segments',
      progress: '0 of 2 frames',
    })
  })

  it('applies a batch in order, and keeps the state when nothing changes', () => {
    const batched = overlayLoadingReducer(INITIAL_OVERLAY_LOADING, {
      type: 'batch',
      actions: [
        { type: 'started', key: 'a', kind: 'segments' },
        { type: 'started', key: 'b', kind: 'segments' },
        { type: 'settled', key: 'a' },
      ],
    })
    expect(overlayStatus(batched, shownAll)).toEqual({
      label: 'Loading segments',
      progress: '1 of 2 frames',
    })
    expect(
      overlayLoadingReducer(batched, {
        type: 'batch',
        actions: [{ type: 'settled', key: 'z' }],
      }),
    ).toBe(batched)
  })
})
