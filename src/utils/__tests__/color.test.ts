import { hexToRgb, toRGB, withChannel } from '../color'

describe('hexToRgb', () => {
  it('parses #rrggbb with or without the hash', () => {
    expect(hexToRgb('#ff0000')).toEqual([255, 0, 0])
    expect(hexToRgb('00FF80')).toEqual([0, 255, 128])
  })

  it('returns black for malformed input', () => {
    expect(hexToRgb('invalid')).toEqual([0, 0, 0])
    expect(hexToRgb('#fff')).toEqual([0, 0, 0])
    expect(hexToRgb('')).toEqual([0, 0, 0])
  })
})

describe('toRGB', () => {
  it('treats non-finite channels as 0', () => {
    expect(toRGB([Number.NaN, 5, Number.POSITIVE_INFINITY])).toEqual([0, 5, 0])
  })

  it('returns the fallback for missing or short colors', () => {
    expect(toRGB(undefined, [255, 255, 0])).toEqual([255, 255, 0])
    expect(toRGB(null, [1, 2, 3])).toEqual([1, 2, 3])
    expect(toRGB([1, 2], [9, 9, 9])).toEqual([9, 9, 9])
  })
})

describe('withChannel', () => {
  it('replaces one channel without mutating the input', () => {
    const color: [number, number, number] = [1, 2, 3]
    expect(withChannel(color, 1, 200)).toEqual([1, 200, 3])
    expect(color).toEqual([1, 2, 3])
  })

  it('clamps the new channel value', () => {
    expect(withChannel([0, 0, 0], 0, 999)).toEqual([255, 0, 0])
    expect(withChannel([0, 0, 0], 2, -1)).toEqual([0, 0, 0])
  })
})
