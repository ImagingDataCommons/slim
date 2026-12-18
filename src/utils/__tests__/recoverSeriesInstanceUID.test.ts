import {
  recoverSeriesInstanceUID,
  seriesUidFromSlide,
} from '../recoverSeriesInstanceUID'

describe('recoverSeriesInstanceUID', () => {
  const uids = [
    '1.2.3.4.5.6.7.8.9.2',
    '1.2.3.4.5.6.7.8.9.2.0',
    '1.2.3.4.5.6.7.8.9.2.0.1',
  ]

  it('returns an exact match', () => {
    expect(recoverSeriesInstanceUID(uids[1], uids)).toBe(uids[1])
  })

  it('stops stripping at the first existing UID', () => {
    /** "...2.0.0" → "...2.0" exists in candidates, do not strip further to "...2" */
    expect(recoverSeriesInstanceUID(`${uids[0]}.0.0`, uids)).toBe(uids[1])
  })

  it('strips multiple trailing .0 when intermediates are absent', () => {
    expect(recoverSeriesInstanceUID(`${uids[0]}.0.0`, [uids[0]])).toBe(uids[0])
  })

  it('prefers the longest prefix when strip does not match', () => {
    expect(recoverSeriesInstanceUID('1.2.3.4.5.6.7.8.9.2.0.1.9', uids)).toBe(
      uids[2],
    )
  })

  it('returns undefined when nothing matches', () => {
    expect(recoverSeriesInstanceUID('9.9.9', uids)).toBeUndefined()
  })
})

describe('seriesUidFromSlide', () => {
  const slide = {
    seriesInstanceUIDs: ['1.2.3.2', '1.2.3.2.0.1'],
  }

  it('falls back to the first UID', () => {
    expect(seriesUidFromSlide(slide)).toBe('1.2.3.2')
  })
})
