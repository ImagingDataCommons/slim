import { lutToCssGradient } from '../lutGradient'

describe('lutToCssGradient', () => {
  it('samples long LUTs down to maxStops including both ends', () => {
    const data = Array.from({ length: 256 }, (_, index) => [index, 0, 0])
    const gradient = lutToCssGradient(data, 90, 5)
    expect(gradient).toBe(
      'linear-gradient(90deg, #000000 0%, #400000 25%, #800000 50%, #bf0000 75%, #ff0000 100%)',
    )
  })

  it('handles single-entry and empty LUTs', () => {
    expect(lutToCssGradient([[1, 2, 3]])).toBe(
      'linear-gradient(90deg, #010203, #010203)',
    )
    expect(lutToCssGradient([])).toBe('')
  })
})
