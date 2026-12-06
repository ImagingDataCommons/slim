import dcmjs from 'dcmjs'

interface DictionaryEntry {
  /** In parentheses, e.g. "(0010,0010)" */
  tag: string
}

/** Data dictionary entries by keyword, e.g. "PatientName" */
const entriesByKeyword = (
  dcmjs.data.DicomMetaDictionary as unknown as {
    nameMap: Record<string, DictionaryEntry | undefined>
  }
).nameMap

/**
 * Words of a DICOM keyword, e.g. "PatientBirthDate" as "Patient Birth
 * Date" and "SOPInstanceUID" as "SOP Instance UID"
 */
export function spellKeyword(keyword: string): string {
  return keyword
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
}

/**
 * A DICOM attribute as tooltips name it: its words and tag, e.g. "Patient
 * Name (0010,0010)". A keyword missing from the dictionary keeps its words
 * alone.
 */
export function describeAttribute(keyword: string): string {
  const entry = entriesByKeyword[keyword]
  const name = spellKeyword(keyword)
  return entry === undefined ? name : `${name} ${entry.tag}`
}

/** {@link describeAttribute} for each keyword, in order */
export function describeAttributes(...keywords: string[]): string[] {
  return keywords.map(describeAttribute)
}
