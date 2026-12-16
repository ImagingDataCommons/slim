import { mapWithConcurrency } from '../mapWithConcurrency'

describe('mapWithConcurrency', () => {
  it('never exceeds the limit', async () => {
    let active = 0
    let peak = 0
    await mapWithConcurrency(
      Array.from({ length: 20 }, (_, index) => index),
      6,
      async () => {
        active += 1
        peak = Math.max(peak, active)
        await Promise.resolve()
        active -= 1
      },
    )
    expect(peak).toBe(6)
  })

  async function peakConcurrency(limit: number): Promise<{
    results: number[]
    peak: number
  }> {
    let active = 0
    let peak = 0
    const results = await mapWithConcurrency([1, 2, 3, 4], limit, async (v) => {
      active += 1
      peak = Math.max(peak, active)
      await Promise.resolve()
      active -= 1
      return v * 10
    })
    return { results, peak }
  }

  it.each([
    ['zero', 0],
    ['negative', -3],
    ['fractional below 1', 0.5],
    ['NaN', Number.NaN],
    ['-Infinity', Number.NEGATIVE_INFINITY],
  ])('runs serially for a %s limit', async (_label, limit) => {
    await expect(peakConcurrency(limit)).resolves.toEqual({
      results: [10, 20, 30, 40],
      peak: 1,
    })
  })
})
