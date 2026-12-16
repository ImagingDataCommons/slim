import { clampLimitValues, parseLimitInput } from '../limits'

describe('clampLimitValues', () => {
  it('pulls the edited lower limit down to the upper limit', () => {
    expect(clampLimitValues([150, 100], 0, 255, 'lower')).toEqual([100, 100])
  })

  it('pushes the edited upper limit up to the lower limit', () => {
    expect(clampLimitValues([150, 100], 0, 255, 'upper')).toEqual([150, 150])
  })

  it('supports fractional limits', () => {
    expect(clampLimitValues([0.25, 1.75], 0, 1)).toEqual([0.25, 1])
  })
})

describe('parseLimitInput', () => {
  it('parses floats by default and integers on request', () => {
    expect(parseLimitInput('0.5')).toBe(0.5)
    expect(parseLimitInput(' 12.9 ', true)).toBe(12)
  })

  it('rejects empty and non-numeric input', () => {
    expect(parseLimitInput('')).toBeUndefined()
    expect(parseLimitInput('abc')).toBeUndefined()
    expect(parseLimitInput('-')).toBeUndefined()
  })
})
