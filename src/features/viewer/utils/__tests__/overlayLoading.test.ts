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
})
