import {
  codedConceptDisplayText,
  codedConceptKey,
  formatCodedConceptSequence,
} from '../codedConcept'

describe('codedConceptKey', () => {
  it('treats missing parts as empty', () => {
    expect(codedConceptKey({})).toBe(':')
  })
})

describe('codedConceptDisplayText', () => {
  it('prefers the trimmed meaning', () => {
    expect(
      codedConceptDisplayText({
        CodeMeaning: ' Homo sapiens ',
        CodeValue: '1',
      }),
    ).toBe('Homo sapiens')
  })

  it('falls back to the code value except for SNOMED CT', () => {
    expect(
      codedConceptDisplayText({
        CodingSchemeDesignator: 'DCM',
        CodeValue: '42',
      }),
    ).toBe('42')
    expect(
      codedConceptDisplayText({
        CodingSchemeDesignator: 'sct',
        CodeValue: '42',
      }),
    ).toBe('')
  })

  it('returns an empty string for non-objects', () => {
    expect(codedConceptDisplayText(null)).toBe('')
    expect(codedConceptDisplayText('Tumor')).toBe('')
    expect(codedConceptDisplayText({})).toBe('')
  })
})

describe('formatCodedConceptSequence', () => {
  it('joins display texts and drops case-insensitive duplicates', () => {
    expect(
      formatCodedConceptSequence([
        { CodeMeaning: 'Carcinoma' },
        { CodeMeaning: 'carcinoma' },
        { CodingSchemeDesignator: 'SCT', CodeValue: '1' },
        { CodeMeaning: 'Adenoma' },
      ]),
    ).toBe('Carcinoma, Adenoma')
  })

  it('returns an empty string for non-arrays', () => {
    expect(formatCodedConceptSequence(undefined)).toBe('')
    expect(formatCodedConceptSequence({ CodeMeaning: 'x' })).toBe('')
  })
})
