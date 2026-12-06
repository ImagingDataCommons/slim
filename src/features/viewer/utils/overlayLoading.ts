/**
 * Loading of the overlays drawn over the slide: segmentation and parametric
 * map frames, and bulk annotation features. The slide's own first image has
 * its own status pill; this one tells that overlays the user turned on are
 * still on their way.
 */
export type OverlayKind = 'segments' | 'maps' | 'annotations'

/**
 * Loads in flight under one key. LABELMAP segments drawn from tiles each
 * load the same frame (same instance and frame number), so a key can have
 * several loads at once and settles when the last one does.
 */
export interface PendingLoad {
  kind: OverlayKind
  count: number
}

export const OVERLAY_KINDS: readonly OverlayKind[] = [
  'segments',
  'maps',
  'annotations',
]

/** Overlay kinds whose loads are frames */
type FrameKind = Exclude<OverlayKind, 'annotations'>

interface FrameProgress {
  /** Frames started since this kind was last idle */
  total: number
  /** Of those, frames that finished (or failed) */
  settled: number
}

export interface OverlayLoading {
  /** Loads in flight, by key, with what they load */
  pending: ReadonlyMap<string, PendingLoad>
  /** Frame progress of each kind, counted from when it was last idle */
  frames: Readonly<Record<FrameKind, FrameProgress>>
}

const NO_FRAMES: FrameProgress = { total: 0, settled: 0 }

export const INITIAL_OVERLAY_LOADING: OverlayLoading = {
  pending: new Map(),
  frames: { segments: NO_FRAMES, maps: NO_FRAMES },
}

function hasPendingOf(
  pending: ReadonlyMap<string, PendingLoad>,
  kind: OverlayKind,
): boolean {
  for (const load of pending.values()) {
    if (load.kind === kind) return true
  }
  return false
}

export type OverlayLoadingAction =
  | { type: 'started'; key: string; kind: OverlayKind }
  | { type: 'settled'; key: string }
  /** New slide, or loads that never reported their end */
  | { type: 'reset' }
  /** Events gathered over one animation frame, applied in order */
  | { type: 'batch'; actions: readonly OverlayLoadingAction[] }

/** Unchanged states keep their identity so no re-render follows */
export function overlayLoadingReducer(
  state: OverlayLoading,
  action: OverlayLoadingAction,
): OverlayLoading {
  switch (action.type) {
    case 'started': {
      const pending = new Map(state.pending)
      const count = state.pending.get(action.key)?.count ?? 0
      pending.set(action.key, { kind: action.kind, count: count + 1 })
      const { kind } = action
      if (kind === 'annotations') return { pending, frames: state.frames }
      /** Another load of a frame already loading is not another frame */
      if (count > 0) return { pending, frames: state.frames }
      const progress = state.frames[kind]
      return {
        pending,
        frames: {
          ...state.frames,
          [kind]: { total: progress.total + 1, settled: progress.settled },
        },
      }
    }
    case 'settled': {
      const load = state.pending.get(action.key)
      if (load === undefined) return state
      const { kind } = load
      if (state.pending.size === 1 && load.count === 1) {
        return INITIAL_OVERLAY_LOADING
      }
      const pending = new Map(state.pending)
      if (load.count > 1) {
        pending.set(action.key, { kind, count: load.count - 1 })
      } else {
        pending.delete(action.key)
      }
      /** A frame counts as settled once its last load has */
      if (kind === 'annotations' || load.count > 1) {
        return { pending, frames: state.frames }
      }
      const progress = state.frames[kind]
      return {
        pending,
        frames: {
          ...state.frames,
          /** A kind that went idle counts its next burst from zero */
          [kind]: hasPendingOf(pending, kind)
            ? { total: progress.total, settled: progress.settled + 1 }
            : NO_FRAMES,
        },
      }
    }
    case 'reset':
      return INITIAL_OVERLAY_LOADING
    case 'batch':
      return action.actions.reduce(
        (next, queued) => overlayLoadingReducer(next, queued),
        state,
      )
    default:
      return state
  }
}

const KIND_LABELS: Record<OverlayKind, string> = {
  segments: 'segments',
  maps: 'parametric maps',
  annotations: 'annotations',
}

export interface OverlayStatus {
  /** What is loading, e.g. "Loading segments"; announced once */
  label: string
  /** How far along the frames are, e.g. "12 of 41 frames"; shown only */
  progress: string | undefined
}

/**
 * What the overlay status pill says, if anything. Only kinds in `shown`
 * count: loads of overlays the user hid keep running, but are no longer
 * theirs to wait for.
 */
export function overlayStatus(
  state: OverlayLoading,
  shown: ReadonlySet<OverlayKind>,
): OverlayStatus | undefined {
  const kinds = new Set(
    [...state.pending.values()]
      .map((load) => load.kind)
      .filter((kind) => shown.has(kind)),
  )
  if (kinds.size === 0) return undefined
  const what = kinds.size === 1 ? KIND_LABELS[[...kinds][0]] : 'overlays'
  let total = 0
  let settled = 0
  for (const kind of kinds) {
    if (kind === 'annotations') continue
    total += state.frames[kind].total
    settled += state.frames[kind].settled
  }
  return {
    label: `Loading ${what}`,
    progress:
      total > 1 ? `${String(settled)} of ${String(total)} frames` : undefined,
  }
}
