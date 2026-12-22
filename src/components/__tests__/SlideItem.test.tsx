import { act, fireEvent, render, screen } from '@testing-library/react'
import type React from 'react'

import type DicomWebManager from '../../DicomWebManager'
import type { Slide } from '../../data/slides'
import { StorageClasses } from '../../data/uids'
import { logger } from '../../utils/logger'
import SlideItem from '../SlideItem'
import { TooltipProvider } from '../ui/tooltip'

const viewer = vi.hoisted(() => ({
  created: 0,
  resizeFactor: undefined as number | undefined,
  render: vi.fn(),
  resize: vi.fn(),
  cleanup: vi.fn(),
}))

vi.mock('dicom-microscopy-viewer', () => ({
  viewer: {
    OverviewImageViewer: class {
      constructor(options: { resizeFactor?: number }) {
        viewer.created += 1
        viewer.resizeFactor = options.resizeFactor
      }
      render = viewer.render
      cleanup = viewer.cleanup
      resize = viewer.resize
    },
  },
}))
/** What the card shows, and the DICOM attribute each value came from */
const display = vi.hoisted(() => ({
  id: 'S-1',
  idSource: undefined as string | undefined,
  stain: '',
  stainSource: undefined as string | undefined,
  magnification: '',
  magnificationSource: undefined as string | undefined,
}))
vi.mock('../../utils/slideDisplay', () => ({
  getMagnificationSource: () => display.magnificationSource,
  getSlideDisplayIdSource: () => display.idSource,
  getSlideStainInfoSource: () => display.stainSource,
  getMagnification: () => display.magnification,
  getSlideDisplayId: () => display.id,
  getSlideStainInfo: () => display.stain,
}))
vi.mock('../ValidationWarning', () => ({ default: () => null }))
const resizeFactor = vi.hoisted(() => vi.fn(() => 1))
vi.mock('../../utils/computeOverviewPreviewResizeFactor', () => ({
  computeOverviewPreviewResizeFactor: resizeFactor,
  SLIDE_PREVIEW_HEIGHT_PX: 100,
}))

const overviewSlide = {
  overviewImages: [{ SeriesInstanceUID: 'o1' }],
  thumbnailImages: [],
  seriesInstanceUIDs: ['s1'],
} as unknown as Slide
const overviewClients = {
  [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]: {} as DicomWebManager,
}

let resizeCallbacks: ResizeObserverCallback[] = []
class CapturingResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resizeCallbacks.push(callback)
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    resizeCallbacks = []
  }
}

describe('SlideItem', () => {
  beforeEach(() => {
    viewer.created = 0
    viewer.render.mockReset()
    viewer.resize.mockReset()
    viewer.cleanup.mockReset()
    resizeCallbacks = []
    resizeFactor.mockClear()
    Object.assign(display, {
      id: 'S-1',
      idSource: undefined,
      stain: '',
      stainSource: undefined,
      magnification: '',
      magnificationSource: undefined,
    })
    vi.stubGlobal('ResizeObserver', CapturingResizeObserver)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(64)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(64)
  })

  /** The tooltip of the detail showing `text`, as assistive tech reads it */
  const tooltipOf = (text: string): HTMLElement => {
    act(() => {
      fireEvent.focus(screen.getByText(text))
    })
    return screen.getByRole('tooltip')
  }

  const renderCard = (
    props: Partial<React.ComponentProps<typeof SlideItem>> = {},
  ) =>
    render(
      <TooltipProvider>
        <SlideItem
          clients={{}}
          slide={overviewSlide}
          onSelect={() => {}}
          {...props}
        />
      </TooltipProvider>,
    )

  it('names the DICOM attribute of each value in its tooltip', () => {
    Object.assign(display, {
      idSource: 'Container Identifier',
      stain: 'H&E',
      stainSource: 'Specimen Description',
      magnification: '40×',
      magnificationSource: 'Objective Lens Power',
    })
    const { unmount } = renderCard()
    expect(tooltipOf('S-1')).toHaveTextContent('Container IdentifierS-1')
    unmount()
    renderCard()
    expect(tooltipOf('H&E')).toHaveTextContent('Specimen DescriptionH&E')
    expect(screen.getByText('40×')).not.toHaveAttribute('title')
  })

  it('names the source of the magnification', () => {
    Object.assign(display, {
      magnification: '40×',
      magnificationSource: 'Objective Lens Power',
    })
    renderCard()
    expect(tooltipOf('40×')).toHaveTextContent('Objective Lens Power40×')
  })

  it('shows the bare value when its source is unknown', () => {
    display.stain = 'H&E'
    renderCard()
    expect(tooltipOf('H&E')).toHaveTextContent(/^H&E$/)
  })

  it('keeps the magnification at the right, after a stain that can shrink', () => {
    Object.assign(display, { stain: 'H&E', magnification: '40×' })
    renderCard()
    expect(screen.getByText('H&E')).toHaveClass('min-w-0', 'flex-1', 'truncate')
    expect(screen.getByText('40×')).toHaveClass('ml-auto', 'flex-none')
  })

  it('sizes the overview for the screen, and redraws only a box with a size', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    renderCard({ clients: overviewClients })
    const [onResize] = resizeCallbacks
    onResize([], {} as ResizeObserver)
    /** The visible 64 px box at 3 device pixels per CSS pixel */
    expect(resizeFactor).toHaveBeenCalledWith(
      overviewSlide.overviewImages[0],
      192,
      192,
    )
    expect(viewer.render).toHaveBeenCalledTimes(1)
    const stage = viewer.render.mock.calls[0][0].container as HTMLElement
    /** Drawn at 256 px and shrunk back, so the slide is not cropped */
    expect(stage.style.width).toBe('256px')
    expect(stage.style.transform).toBe('scale(0.25)')

    /** A collapsed panel: nothing is resized or drawn */
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0)
    onResize([], {} as ResizeObserver)
    expect(viewer.resize).not.toHaveBeenCalled()
    expect(viewer.render).toHaveBeenCalledTimes(1)
    expect(stage.style.width).toBe('256px')

    /** Open again, wider: refitted */
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320)
    onResize([], {} as ResizeObserver)
    expect(viewer.resize).toHaveBeenCalledTimes(1)
    expect(viewer.render).toHaveBeenCalledTimes(2)
    expect(stage.style.width).toBe('1280px')
    expect(stage.style.height).toBe('256px')
  })

  it('requests the overview at the computed size', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    resizeFactor.mockReturnValueOnce(0.25)
    renderCard({ clients: overviewClients })
    resizeCallbacks[0]([], {} as ResizeObserver)
    expect(viewer.resizeFactor).toBe(0.25)
  })

  it('keeps the overview sharp for a denser screen than the current one', () => {
    vi.stubGlobal('devicePixelRatio', 1)
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    renderCard({ clients: overviewClients })
    resizeCallbacks[0]([], {} as ResizeObserver)
    expect(resizeFactor).toHaveBeenCalledWith(
      overviewSlide.overviewImages[0],
      128,
      128,
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stops retrying an overview that cannot be shown', () => {
    viewer.render.mockImplementation(() => {
      throw new Error('no overview')
    })
    const logError = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const slide = {
      overviewImages: [{ SeriesInstanceUID: 'o1' }],
      thumbnailImages: [],
      seriesInstanceUIDs: ['s1'],
    } as unknown as Slide
    const clients = {
      [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]: {} as DicomWebManager,
    }

    renderCard({ clients, slide })
    const [onResize] = resizeCallbacks
    expect(() => {
      onResize([], {} as ResizeObserver)
    }).not.toThrow()

    expect(viewer.created).toBe(1)
    expect(viewer.cleanup).toHaveBeenCalled()
    expect(logError).toHaveBeenCalled()
    expect(resizeCallbacks).toEqual([])
  })

  it('keeps an empty thumbnail when the first resize fails', () => {
    viewer.resize.mockImplementation(() => {
      throw new Error('no size')
    })
    const logError = vi.spyOn(logger, 'error').mockImplementation(() => {})
    let frame: FrameRequestCallback | undefined
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frame = callback
      return 1
    })
    const slide = {
      overviewImages: [{ SeriesInstanceUID: 'o1' }],
      thumbnailImages: [],
      seriesInstanceUIDs: ['s1'],
    } as unknown as Slide
    const clients = {
      [StorageClasses.VL_WHOLE_SLIDE_MICROSCOPY_IMAGE]: {} as DicomWebManager,
    }

    const { unmount } = renderCard({ clients, slide })
    resizeCallbacks[0]([], {} as ResizeObserver)
    expect(() => frame?.(0)).not.toThrow()

    expect(viewer.cleanup).toHaveBeenCalledTimes(1)
    expect(logError).toHaveBeenCalled()
    unmount()
    expect(viewer.cleanup).toHaveBeenCalledTimes(1)
  })
})
