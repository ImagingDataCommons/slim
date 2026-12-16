import {
  constrainBoundsToCard,
  fitOverviewMapSize,
  MAX_OVERVIEW_BOX_PX,
  overviewMapSizeBounds,
  PREFERRED_OVERVIEW_BOX_PX,
} from '../fitOverviewMapSize'

describe('fitOverviewMapSize', () => {
  it('fits a normal aspect ratio inside the OL-sized preferred box', () => {
    const bounds = overviewMapSizeBounds(1000, 800)
    const fitted = fitOverviewMapSize(400, 300, bounds)
    expect(fitted.width).toBeLessThanOrEqual(bounds.preferredMaxWidth + 0.01)
    expect(fitted.height).toBeLessThanOrEqual(bounds.preferredMaxHeight + 0.01)
    expect(fitted.width / fitted.height).toBeCloseTo(400 / 300)
    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(
      PREFERRED_OVERVIEW_BOX_PX + 0.01,
    )
  })

  it('treats wide and tall extremes with matching absolute box caps', () => {
    const bounds = overviewMapSizeBounds(1000, 1000)
    const wide = fitOverviewMapSize(5000, 50, bounds)
    const tall = fitOverviewMapSize(50, 5000, bounds)
    expect(wide.width).toBeCloseTo(MAX_OVERVIEW_BOX_PX)
    expect(tall.height).toBeCloseTo(MAX_OVERVIEW_BOX_PX)
    expect(wide.width).toBeCloseTo(tall.height)
    expect(wide.height).toBeCloseTo(tall.width)
  })
})

describe('constrainBoundsToCard', () => {
  const card = { width: 186, height: 120 }

  it('caps the width and preferred height to the card box', () => {
    const bounds = constrainBoundsToCard(
      overviewMapSizeBounds(2000, 1200),
      card,
    )
    expect(bounds.maxMapWidth).toBe(186)
    expect(bounds.preferredMaxWidth).toBe(186)
    expect(bounds.preferredMaxHeight).toBe(120)
    expect(bounds.maxMapHeight).toBe(MAX_OVERVIEW_BOX_PX)
  })

  it('keeps tighter viewport bounds on small viewports', () => {
    const base = overviewMapSizeBounds(300, 200)
    const bounds = constrainBoundsToCard(base, card)
    expect(bounds.maxMapWidth).toBe(base.maxMapWidth)
    expect(bounds.preferredMaxHeight).toBe(base.preferredMaxHeight)
    expect(bounds.preferredMaxHeight).toBeLessThan(base.maxMapHeight)
    expect(bounds.minMapWidth).toBeLessThanOrEqual(bounds.maxMapWidth)
  })
})
