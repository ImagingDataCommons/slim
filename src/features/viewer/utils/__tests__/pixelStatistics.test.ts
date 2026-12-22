import {
  computePixelRange,
  FRAMES_SAMPLED_PER_OPTICAL_PATH,
  type PixelStatistics,
  recordFrameStatistics,
} from '../pixelStatistics'

describe('recordFrameStatistics', () => {
  it('folds the first few frames of each optical path, then stops', () => {
    const statistics = new Map<string, PixelStatistics>()
    recordFrameStatistics(statistics, '1', new Uint8Array([4, 9]))
    recordFrameStatistics(statistics, '1', new Uint8Array([2, 30]))
    recordFrameStatistics(statistics, '2', new Uint8Array([7]))
    for (let frame = 2; frame < FRAMES_SAMPLED_PER_OPTICAL_PATH; frame++) {
      recordFrameStatistics(statistics, '1', new Uint8Array([5]))
    }
    /** Past the sample: ignored */
    recordFrameStatistics(statistics, '1', new Uint8Array([0, 255]))

    expect(statistics.get('1')).toEqual({
      min: 2,
      max: 30,
      numFramesSampled: FRAMES_SAMPLED_PER_OPTICAL_PATH,
    })
    expect(statistics.get('2')).toEqual({ min: 7, max: 7, numFramesSampled: 1 })
  })

  it('ignores missing and empty pixel data', () => {
    const statistics = new Map<string, PixelStatistics>()
    recordFrameStatistics(statistics, '1', null)
    recordFrameStatistics(statistics, '1', undefined)
    recordFrameStatistics(statistics, '1', new Uint8Array(0))

    expect(statistics.size).toBe(0)
  })
})

describe('computePixelRange', () => {
  it('handles frames larger than the spread argument limit', () => {
    const pixels = new Uint16Array(2 ** 18)
    pixels[3] = 7
    pixels[2 ** 18 - 1] = 65535
    expect(computePixelRange(pixels)).toEqual({ min: 0, max: 65535 })
  })
})
