import { hasIccProfile } from '../iccProfile'

describe('hasIccProfile', () => {
  it('detects a bulk data profile', () => {
    expect(
      hasIccProfile({
        OpticalPathSequence: [{}],
        bulkdataReferences: {
          OpticalPathSequence: [{ ICCProfile: { BulkDataURI: 'x' } }],
        },
      }),
    ).toBe(true)
  })

  it('reports a missing profile', () => {
    expect(
      hasIccProfile({ OpticalPathSequence: [{}], bulkdataReferences: {} }),
    ).toBe(false)
    expect(
      hasIccProfile({
        OpticalPathSequence: [{ ICCProfile: null }],
        bulkdataReferences: { OpticalPathSequence: [{}] },
      }),
    ).toBe(false)
    expect(
      hasIccProfile({
        OpticalPathSequence: [],
        bulkdataReferences: { OpticalPathSequence: 'invalid' },
      }),
    ).toBe(false)
  })
})
