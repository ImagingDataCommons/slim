import { dicomLabToRgb8 } from '../cielab'
import { getSegmentationType, getSegmentColor } from '../segmentColors'

vi.mock('../cielab', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../cielab')>()
  return { ...actual, dicomLabToRgb8: vi.fn(actual.dicomLabToRgb8) }
})

describe('getSegmentColor', () => {
  const segmentSequence = [
    { SegmentNumber: 1, RecommendedDisplayCIELabValue: [50, 10, -20] },
    { SegmentNumber: 2 },
    { SegmentNumber: 3, RecommendedDisplayCIELabValue: [1, 2] },
    { SegmentNumber: 4, RecommendedDisplayCIELabValue: ['a', 'b', 'c'] },
  ]

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('converts the recommended CIELab value to 8-bit RGB', () => {
    const color = getSegmentColor({ segmentSequence, segmentNumber: 1 })
    expect(color).toHaveLength(3)
    for (const channel of color ?? []) {
      expect(Number.isInteger(channel)).toBe(true)
      expect(channel).toBeGreaterThanOrEqual(0)
      expect(channel).toBeLessThanOrEqual(255)
    }
  })

  it('converts relative to D50, like the viewer', () => {
    expect(
      getSegmentColor({
        segmentSequence: [
          {
            SegmentNumber: 1,
            RecommendedDisplayCIELabValue: [34885, 53485, 50171],
          },
        ],
        segmentNumber: 1,
      }),
    ).toEqual(dicomLabToRgb8([34885, 53485, 50171]))
    expect(dicomLabToRgb8).toHaveBeenCalledWith([34885, 53485, 50171])
  })

  it('clamps the converted channels', () => {
    vi.mocked(dicomLabToRgb8).mockReturnValueOnce([300, 127.6, -5])
    expect(getSegmentColor({ segmentSequence, segmentNumber: 1 })).toEqual([
      255, 128, 0,
    ])
  })

  it('returns null without a usable color', () => {
    expect(getSegmentColor({ segmentSequence, segmentNumber: 2 })).toBeNull()
    expect(getSegmentColor({ segmentSequence, segmentNumber: 3 })).toBeNull()
    expect(getSegmentColor({ segmentSequence, segmentNumber: 4 })).toBeNull()
    expect(getSegmentColor({ segmentSequence, segmentNumber: 9 })).toBeNull()
    expect(
      getSegmentColor({ segmentSequence: undefined, segmentNumber: 1 }),
    ).toBeNull()
  })

  it('returns null when the conversion throws', () => {
    vi.mocked(dicomLabToRgb8).mockImplementationOnce(() => {
      throw new Error('bad lab')
    })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(getSegmentColor({ segmentSequence, segmentNumber: 1 })).toBeNull()
  })
})

describe('getSegmentationType', () => {
  it('returns the SegmentationType when present', () => {
    expect(getSegmentationType({ SegmentationType: 'FRACTIONAL' })).toBe(
      'FRACTIONAL',
    )
  })

  it('defaults to BINARY', () => {
    expect(getSegmentationType({})).toBe('BINARY')
    expect(getSegmentationType({ SegmentationType: null })).toBe('BINARY')
    expect(getSegmentationType(undefined)).toBe('BINARY')
    expect(getSegmentationType(null)).toBe('BINARY')
  })
})
