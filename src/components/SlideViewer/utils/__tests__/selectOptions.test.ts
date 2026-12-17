import {
  buildCodedConceptOptions,
  buildGeometryTypeOptions,
  buildPresentationStateOptions,
  DEFAULT_PRESENTATION_STATE_VALUE,
  findOptionItem,
  fromPresentationStateValue,
  selectedConceptValue,
  toPresentationStateValue,
} from '../selectOptions'

const tumor = {
  CodeValue: '108369006',
  CodingSchemeDesignator: 'SCT',
  CodeMeaning: 'Tumor',
}
const necrosis = {
  CodeValue: '6574001',
  CodingSchemeDesignator: 'SCT',
  CodeMeaning: 'Necrosis',
}

describe('buildCodedConceptOptions', () => {
  it('gives missing and duplicate codes unique index-based values', () => {
    const options = buildCodedConceptOptions(
      [
        { CodeMeaning: 'A' },
        { CodeMeaning: 'B', CodeValue: '' },
        tumor,
        { ...tumor },
      ],
      'evaluation',
    )
    const values = options.map((option) => option.value)
    expect(values).toEqual([
      'evaluation-0',
      'evaluation-1',
      'SCT-108369006',
      'evaluation-3',
    ])
    expect(new Set(values).size).toBe(values.length)
  })

  it('keeps the concept on each option for lookup', () => {
    const options = buildCodedConceptOptions([tumor, necrosis], 'finding')
    expect(findOptionItem(options, 'SCT-6574001')).toBe(necrosis)
    expect(findOptionItem(options, 'missing')).toBeUndefined()
  })
})

describe('selectedConceptValue', () => {
  const options = buildCodedConceptOptions([tumor, necrosis], 'finding')

  it('finds the option for an equal concept', () => {
    expect(selectedConceptValue(options, { ...necrosis })).toBe('SCT-6574001')
  })

  it('returns an empty string for no or unknown selection', () => {
    expect(selectedConceptValue(options, undefined)).toBe('')
    expect(
      selectedConceptValue(options, { CodeValue: 'x', CodeMeaning: 'X' }),
    ).toBe('')
  })
})

describe('buildGeometryTypeOptions', () => {
  it('labels known geometry types and keeps unknown names', () => {
    expect(
      buildGeometryTypeOptions(['point', 'freehandline', 'ellipse', 'point']),
    ).toEqual([
      { value: 'point', label: 'Point', item: undefined },
      { value: 'freehandline', label: 'Line (freehand)', item: undefined },
      { value: 'ellipse', label: 'ellipse', item: undefined },
    ])
  })
})

describe('presentation state value mapping', () => {
  it('round-trips UIDs and the sentinel', () => {
    expect(toPresentationStateValue(undefined)).toBe(
      DEFAULT_PRESENTATION_STATE_VALUE,
    )
    expect(toPresentationStateValue('1.2')).toBe('1.2')
    expect(
      fromPresentationStateValue(DEFAULT_PRESENTATION_STATE_VALUE),
    ).toBeUndefined()
    expect(fromPresentationStateValue('1.2')).toBe('1.2')
  })
})

describe('buildPresentationStateOptions', () => {
  it('lists each selectable state once, then Default', () => {
    const options = buildPresentationStateOptions([
      { SOPInstanceUID: '1.2.3', ContentDescription: 'DAPI' },
      { SOPInstanceUID: '1.2.3', ContentDescription: 'Duplicate' },
      { ContentDescription: 'No UID' },
      { SOPInstanceUID: '1.2.4' },
    ])

    expect(options.map((option) => [option.value, option.label])).toEqual([
      ['1.2.3', 'DAPI'],
      ['1.2.4', 'Untitled'],
      [expect.any(String), 'Default'],
    ])
  })
})
