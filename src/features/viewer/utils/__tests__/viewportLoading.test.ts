import {
  INITIAL_VIEWPORT_LOADING,
  INITIAL_VIEWPORT_LOADING_PHASE,
  nextViewportLoadingPhase,
  type ViewportLoadingAction,
  type ViewportLoadingEvent,
  type ViewportLoadingPhase,
  viewportLoadingReducer,
  viewportStatusLabel,
} from '../viewportLoading'

const reduce = (actions: ViewportLoadingAction[]) =>
  actions.reduce(viewportLoadingReducer, INITIAL_VIEWPORT_LOADING)

describe('viewportLoadingReducer', () => {
  it('tracks the busy flag and the first-image phase together', () => {
    expect(reduce([{ type: 'loadingStarted' }])).toEqual({
      isLoading: true,
      phase: 'loading',
      colorProfile: 'none',
      isColorProfileToggle: false,
    })
    expect(
      reduce([{ type: 'loadingStarted' }, { type: 'loadingEnded' }]),
    ).toEqual({
      isLoading: false,
      phase: 'ready',
      colorProfile: 'none',
      isColorProfileToggle: false,
    })
  })

  it('keeps the busy flag when loading fails', () => {
    expect(
      reduce([{ type: 'loadingStarted' }, { type: 'loadingFailed' }]),
    ).toEqual({
      isLoading: true,
      phase: 'ready',
      colorProfile: 'none',
      isColorProfileToggle: false,
    })
  })

  it('returns the same state when nothing changes', () => {
    expect(
      viewportLoadingReducer(INITIAL_VIEWPORT_LOADING, { type: 'reset' }),
    ).toBe(INITIAL_VIEWPORT_LOADING)
  })
})

const run = (events: ViewportLoadingEvent[]): ViewportLoadingPhase =>
  events.reduce(nextViewportLoadingPhase, INITIAL_VIEWPORT_LOADING_PHASE)

describe('color profile', () => {
  const start = (hasColorProfiles: boolean) =>
    ({ type: 'frameStarted', hasColorProfiles }) as const
  const settle = (hasPendingFrames: boolean) =>
    ({ type: 'frameSettled', hasPendingFrames }) as const

  it('announces the profile from the first image until it is drawn again', () => {
    const steps = [
      { type: 'reset', expectsColorProfile: true },
      start(false),
      settle(false),
      start(true),
      settle(true),
      settle(false),
      { type: 'colorProfileDrawn' },
    ] as const
    const labels: Array<string | undefined> = []
    steps.reduce((state, action) => {
      const next = viewportLoadingReducer(state, action)
      labels.push(viewportStatusLabel(next))
      return next
    }, INITIAL_VIEWPORT_LOADING)

    expect(labels).toEqual([
      'Loading slide',
      'Loading slide',
      'Applying color profile',
      'Applying color profile',
      'Applying color profile',
      /** Loaded, not yet drawn */
      'Applying color profile',
      undefined,
    ])
  })

  it('announces a toggle until the image is drawn again, ignoring older frames', () => {
    const settled = reduce([{ type: 'reset' }, start(false), settle(false)])
    expect(viewportStatusLabel(settled)).toBeUndefined()

    const toggled = viewportLoadingReducer(settled, {
      type: 'colorProfileToggled',
    })
    expect(toggled.isColorProfileToggle).toBe(true)
    expect(viewportStatusLabel(toggled)).toBe('Updating colors')

    /** A frame from before the swap settling does not end the redraw */
    const stale = viewportLoadingReducer(toggled, settle(false))
    expect(stale.colorProfile).toBe('requested')

    const drawn = [
      start(false),
      settle(false),
      { type: 'colorProfileDrawn' } as const,
    ].reduce(viewportLoadingReducer, stale)
    expect(drawn.colorProfile).toBe('none')
    expect(drawn.isColorProfileToggle).toBe(false)
    expect(viewportStatusLabel(drawn)).toBeUndefined()
  })

  it('waits for the swap DMV reports, not for frames, when it can', () => {
    const toggled = reduce([
      { type: 'reset' },
      start(false),
      settle(false),
      { type: 'colorProfileToggled', awaitsSwap: true },
    ])
    expect(toggled.colorProfile).toBe('swapping')
    expect(viewportStatusLabel(toggled)).toBe('Updating colors')

    /** Old-layer frames during the swap do not move it on */
    const panned = [start(false), settle(false)].reduce(
      viewportLoadingReducer,
      toggled,
    )
    expect(panned.colorProfile).toBe('swapping')

    const swapped = viewportLoadingReducer(panned, {
      type: 'colorProfileSwapped',
    })
    expect(swapped.colorProfile).toBe('drawing')
    const drawn = viewportLoadingReducer(swapped, { type: 'colorProfileDrawn' })
    expect(drawn.colorProfile).toBe('none')
    expect(drawn.isColorProfileToggle).toBe(false)
  })

  it('ignores a swap that arrives after the slide was reset', () => {
    const state = reduce([
      { type: 'colorProfileToggled', awaitsSwap: true },
      { type: 'reset' },
      { type: 'colorProfileSwapped' },
    ])
    expect(state.colorProfile).toBe('none')
  })

  it('stops announcing a profile that never arrives', () => {
    const state = reduce([
      { type: 'reset', expectsColorProfile: true },
      settle(false),
      { type: 'colorProfileTimedOut' },
    ])
    expect(viewportStatusLabel(state)).toBeUndefined()
  })
})

describe('nextViewportLoadingPhase', () => {
  it('stays ready while the user pans and zooms', () => {
    expect(run(['started', 'ended', 'started'])).toBe('ready')
  })
})
