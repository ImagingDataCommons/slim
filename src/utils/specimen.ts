import { describeAttribute } from './dicom/attributeName'
import { type CodedConceptLike, isSameCodedConcept } from './dicom/codedConcept'

interface CodeLike {
  CodeValue: string
  CodingSchemeDesignator: string
  CodeMeaning: string
}

export interface PreparationStepItemLike {
  ValueType: string
  ConceptNameCodeSequence: CodeLike[]
  ConceptCodeSequence?: CodeLike[]
  TextValue?: string
}

export interface SpecimenPreparationLike {
  SpecimenPreparationStepContentItemSequence?: PreparationStepItemLike[]
}

export interface SpecimenDescriptionLike {
  SpecimenShortDescription?: string
  PrimaryAnatomicStructureSequence?: Array<
    CodeLike & { PrimaryAnatomicStructureModifierSequence?: CodeLike[] }
  >
  SpecimenPreparationSequence?: SpecimenPreparationLike[]
}

export interface SpecimenAttribute {
  name: string
  value: string
  /** Where the value is read from, for the label's tooltip */
  sources: string[]
}

/** TID 8001 "Specimen Preparation" concept names */
export const SPECIMEN_STEP_CODES = {
  PROCESSING_TYPE: {
    CodeValue: '111701',
    CodingSchemeDesignator: 'DCM',
  },
  PARENT_SPECIMEN_IDENTIFIER: {
    CodeValue: '111705',
    CodingSchemeDesignator: 'DCM',
  },
  COLLECTION_METHOD: {
    CodeValue: '17636008',
    CodingSchemeDesignator: 'SCT',
  },
  FIXATIVE: {
    CodeValue: '430864009',
    CodingSchemeDesignator: 'SCT',
  },
  EMBEDDING_MEDIUM: {
    CodeValue: '430863003',
    CodingSchemeDesignator: 'SCT',
  },
  STAIN: {
    CodeValue: '424361007',
    CodingSchemeDesignator: 'SCT',
  },
} as const satisfies Record<string, CodedConceptLike>

/** Embedding medium "Paraffin wax" */
export const PARAFFIN_WAX = {
  CodeValue: '311731000',
  CodingSchemeDesignator: 'SCT',
} as const satisfies CodedConceptLike

/**
 * Names of paraffin as an embedding medium, lowercase with runs of spaces
 * and hyphens as one space. Only whole names count, so "paraffin-free
 * medium" or "paraffin substitute" are not taken for paraffin.
 */
const PARAFFIN_NAMES = new Set([
  'paraffin',
  'paraffin wax',
  'paraffin embedded',
])

function isParaffinName(text: string | undefined): boolean {
  if (text === undefined) return false
  return PARAFFIN_NAMES.has(
    text
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, ' '),
  )
}

function matchesCode(
  code: CodeLike | undefined,
  ref: CodedConceptLike,
): boolean {
  return code !== undefined && isSameCodedConcept(code, ref)
}

const CODE_STEP_LABELS: Array<{ code: CodedConceptLike; name: string }> = [
  { code: SPECIMEN_STEP_CODES.COLLECTION_METHOD, name: 'Collection' },
  { code: SPECIMEN_STEP_CODES.FIXATIVE, name: 'Fixation' },
  { code: SPECIMEN_STEP_CODES.EMBEDDING_MEDIUM, name: 'Embedding' },
]

function getStepItems(
  description: SpecimenDescriptionLike,
): PreparationStepItemLike[] {
  return (description.SpecimenPreparationSequence ?? []).flatMap(
    (step) => step.SpecimenPreparationStepContentItemSequence ?? [],
  )
}

/** Stain value of a preparation step item, if the item describes a stain */
function getStainValue(item: PreparationStepItemLike): string | undefined {
  if (
    !matchesCode(item.ConceptNameCodeSequence?.[0], SPECIMEN_STEP_CODES.STAIN)
  )
    return undefined
  if (item.ValueType === 'CODE')
    return item.ConceptCodeSequence?.[0]?.CodeMeaning
  if (item.ValueType === 'TEXT') return item.TextValue
  return undefined
}

/**
 * A preparation step is a content item, so its source is the step sequence
 * and the concept naming the item, e.g. "Tissue Fixative (SCT 430864009)"
 */
function stepSources(name: CodeLike | undefined): string[] {
  const sources = [
    describeAttribute('SpecimenPreparationStepContentItemSequence'),
  ]
  if (name !== undefined) {
    sources.push(
      `${name.CodeMeaning} (${name.CodingSchemeDesignator} ${name.CodeValue})`,
    )
  }
  return sources
}

function getPreparationStepAttribute(
  item: PreparationStepItemLike,
  showStain: boolean,
): SpecimenAttribute | undefined {
  const name = item.ConceptNameCodeSequence?.[0]
  const sources = stepSources(name)
  if (item.ValueType === 'CODE') {
    const value = item.ConceptCodeSequence?.[0]?.CodeMeaning
    if (value === undefined) return undefined
    if (matchesCode(name, SPECIMEN_STEP_CODES.PROCESSING_TYPE)) return undefined
    const label = CODE_STEP_LABELS.find((entry) =>
      matchesCode(name, entry.code),
    )
    if (label !== undefined) return { name: label.name, value, sources }
    if (showStain && matchesCode(name, SPECIMEN_STEP_CODES.STAIN)) {
      return { name: 'Staining', value, sources }
    }
    return undefined
  }
  if (item.ValueType === 'TEXT') {
    const value = item.TextValue
    if (value === undefined) return undefined
    if (matchesCode(name, SPECIMEN_STEP_CODES.STAIN)) {
      return showStain ? { name: 'Staining', value, sources } : undefined
    }
    if (matchesCode(name, SPECIMEN_STEP_CODES.PARENT_SPECIMEN_IDENTIFIER)) {
      return { name: 'Parent', value, sources }
    }
  }
  return undefined
}

/** Description, anatomy, modifiers and preparation steps of one specimen */
export function buildSpecimenAttributes(
  description: SpecimenDescriptionLike,
  { showStain }: { showStain: boolean },
): SpecimenAttribute[] {
  const attributes: SpecimenAttribute[] = []

  if (description.SpecimenShortDescription !== undefined) {
    attributes.push({
      name: 'Description',
      value: description.SpecimenShortDescription,
      sources: [describeAttribute('SpecimenShortDescription')],
    })
  }

  const structures = description.PrimaryAnatomicStructureSequence ?? []
  if (structures.length > 0) {
    attributes.push({
      name: 'Anatomy',
      value: structures.map((item) => item.CodeMeaning).join(', '),
      sources: [describeAttribute('PrimaryAnatomicStructureSequence')],
    })
    const modifiers = structures.find(
      (item) => item.PrimaryAnatomicStructureModifierSequence !== undefined,
    )?.PrimaryAnatomicStructureModifierSequence
    if (modifiers !== undefined && modifiers.length > 0) {
      attributes.push({
        name: 'Modifier',
        value: modifiers.map((item) => item.CodeMeaning).join(', '),
        sources: [
          describeAttribute('PrimaryAnatomicStructureModifierSequence'),
        ],
      })
    }
  }

  for (const item of getStepItems(description)) {
    const attribute = getPreparationStepAttribute(item, showStain)
    if (attribute !== undefined) attributes.push(attribute)
  }

  return attributes
}

/** Unique stains (coded or free text) across all specimen descriptions */
export function getSpecimenStains(
  specimenDescriptions: SpecimenDescriptionLike[] | undefined,
): string[] {
  const stains: string[] = []
  for (const description of specimenDescriptions ?? []) {
    for (const item of getStepItems(description)) {
      const stain = getStainValue(item)?.trim()
      if (stain !== undefined && stain !== '' && !stains.includes(stain)) {
        stains.push(stain)
      }
    }
  }
  return stains
}

/**
 * Whether a specimen description records paraffin as the embedding medium:
 * coded as Paraffin wax (SCT 311731000), or with a code meaning or text
 * that names paraffin ("Paraffin", "paraffin wax", "Paraffin-embedded"), but
 * not "non-paraffin resin", "paraffin-free medium" or "paraffin substitute".
 * Formalin-fixed paraffin-embedded (FFPE) sections are the ones read for
 * diagnosis; frozen sections are not.
 */
export function isEmbeddedInParaffin(
  specimenDescriptions?: SpecimenDescriptionLike[],
): boolean {
  return (specimenDescriptions ?? []).some((description) =>
    getStepItems(description).some((item) => {
      if (
        !matchesCode(
          item.ConceptNameCodeSequence?.[0],
          SPECIMEN_STEP_CODES.EMBEDDING_MEDIUM,
        )
      )
        return false
      const value = item.ConceptCodeSequence?.[0]
      if (matchesCode(value, PARAFFIN_WAX)) return true
      const text =
        item.ValueType === 'TEXT' ? item.TextValue : value?.CodeMeaning
      return isParaffinName(text)
    }),
  )
}
