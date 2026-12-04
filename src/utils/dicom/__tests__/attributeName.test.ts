import {
  describeAttribute,
  describeAttributes,
  spellKeyword,
} from '../attributeName'

describe('spellKeyword', () => {
  it('splits a keyword into words, keeping acronyms whole', () => {
    expect(spellKeyword('PatientBirthDate')).toBe('Patient Birth Date')
    expect(spellKeyword('SOPInstanceUID')).toBe('SOP Instance UID')
    expect(spellKeyword('StudyID')).toBe('Study ID')
  })
})

describe('describeAttribute', () => {
  it('names an attribute with its tag', () => {
    expect(describeAttribute('PatientName')).toBe('Patient Name (0010,0010)')
    expect(describeAttribute('SeriesDescription')).toBe(
      'Series Description (0008,103E)',
    )
  })

  it('keeps the words alone for a keyword the dictionary lacks', () => {
    expect(describeAttribute('NotAKeyword')).toBe('Not A Keyword')
  })

  it('describes several attributes in order', () => {
    expect(describeAttributes('StudyDate', 'StudyTime')).toEqual([
      'Study Date (0008,0020)',
      'Study Time (0008,0030)',
    ])
  })
})
