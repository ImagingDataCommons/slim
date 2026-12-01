import { dicomLabToLab, dicomLabToRgb, dicomLabToRgb8 } from '../cielab'

describe('cielab', () => {
  describe('dicomLabToLab', () => {
    it('decodes the 16-bit DICOM encoding', () => {
      expect(dicomLabToLab([0, 0, 0])).toEqual([0, -128, -128])
      const [L, a, b] = dicomLabToLab([65535, 65535, 65535])
      expect(L).toBeCloseTo(100)
      expect(a).toBeCloseTo(127)
      expect(b).toBeCloseTo(127)
    })
  })

  describe('dicomLabToRgb8', () => {
    /**
     * D50-relative encodings of the sRGB primaries, as DCMTK, highdicom and
     * dcmjs 1.x write them
     */
    it.each([
      ['red', [35579, 53663, 50858], [255, 0, 0]],
      ['green', [57552, 12523, 53712], [0, 255, 0]],
      ['blue', [19378, 50446, 4104], [0, 0, 255]],
      ['yellow', [63967, 28848, 56898], [255, 255, 0]],
      ['cyan', [59418, 19877, 29051], [0, 255, 255]],
      ['magenta', [39432, 56936, 17347], [255, 0, 255]],
      ['white', [65535, 32896, 32896], [255, 255, 255]],
    ])('gives %s for its D50 encoding', (_name, lab, rgb) => {
      expect(dicomLabToRgb8(lab)).toEqual(rgb)
    })

    it('gives black for L = 0', () => {
      expect(dicomLabToRgb8([0, 32896, 32896])).toEqual([0, 0, 0])
    })

    it('does not treat the value as relative to D65', () => {
      /** The D65-relative encoding of blue (dcmjs 0.x) is not pure blue */
      expect(dicomLabToRgb8([21170, 53249, 5174])).toEqual([91, 0, 255])
    })

    it('clamps colors outside the sRGB gamut', () => {
      const rgb = dicomLabToRgb([65535, 65535, 0])
      for (const channel of rgb) {
        expect(channel).toBeGreaterThanOrEqual(0)
        expect(channel).toBeLessThanOrEqual(1)
      }
    })
  })
})
