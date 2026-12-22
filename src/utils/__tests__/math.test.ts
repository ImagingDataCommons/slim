import { clamp } from '../math'

describe('clamp', () => {
  it('maps NaN to the lower bound', () => {
    expect(clamp(Number.NaN, 2, 5)).toBe(2)
  })
})
