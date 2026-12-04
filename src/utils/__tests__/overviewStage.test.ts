import {
  MIN_OVERVIEW_RENDER_SIDE_PX,
  sizeOverviewStage,
} from '../overviewStage'

function box(width: number, height: number): HTMLElement {
  const element = document.createElement('div')
  Object.defineProperty(element, 'clientWidth', { value: width })
  Object.defineProperty(element, 'clientHeight', { value: height })
  return element
}

describe('sizeOverviewStage', () => {
  it('draws a small box larger and shrinks it back to fit', () => {
    const stage = document.createElement('div')
    sizeOverviewStage(stage, box(100, 80))
    /** The short side reaches the minimum: 256 / 80 = 3.2 */
    expect(stage.style.width).toBe('320px')
    expect(stage.style.height).toBe(`${MIN_OVERVIEW_RENDER_SIDE_PX}px`)
    expect(stage.style.transform).toBe('scale(0.3125)')
  })

  it('keeps a box that is large enough as it is', () => {
    const stage = document.createElement('div')
    sizeOverviewStage(stage, box(400, 300))
    expect(stage.style.width).toBe('400px')
    expect(stage.style.height).toBe('300px')
    expect(stage.style.transform).toBe('scale(1)')
  })

  it('leaves the stage as it was for a box with no width or height', () => {
    const stage = document.createElement('div')
    expect(sizeOverviewStage(stage, box(100, 80))).toBe(true)
    /** A collapsed panel: no width, the preview's fixed height */
    expect(sizeOverviewStage(stage, box(0, 120))).toBe(false)
    expect(sizeOverviewStage(stage, box(0, 0))).toBe(false)
    expect(stage.style.width).toBe('320px')
    expect(stage.style.height).toBe('256px')
  })
})
