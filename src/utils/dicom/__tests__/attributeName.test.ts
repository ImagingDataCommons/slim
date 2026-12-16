import { describeAttribute, describeAttributes } from '../attributeName'

describe('describeAttribute', () => {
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
