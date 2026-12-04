import type * as dmv from 'dicom-microscopy-viewer'

import { createSlides } from '../slides'

/** Embedding medium step of a specimen preparation, as coded or as text */
function embeddedIn(medium: { code?: string; meaning: string; text?: true }) {
  const name = {
    CodeValue: '430863003',
    CodingSchemeDesignator: 'SCT',
    CodeMeaning: 'Embedding medium',
  }
  const item =
    medium.text === true
      ? {
          ValueType: 'TEXT',
          ConceptNameCodeSequence: [name],
          TextValue: medium.meaning,
        }
      : {
          ValueType: 'CODE',
          ConceptNameCodeSequence: [name],
          ConceptCodeSequence: [
            {
              CodeValue: medium.code ?? '',
              CodingSchemeDesignator: 'SCT',
              CodeMeaning: medium.meaning,
            },
          ],
        }
  return [
    {
      SpecimenPreparationSequence: [
        { SpecimenPreparationStepContentItemSequence: [item] },
      ],
    },
  ]
}

const PARAFFIN = embeddedIn({ code: '311731000', meaning: 'Paraffin wax' })
const FROZEN = embeddedIn({
  code: '433469005',
  meaning: 'Tissue freezing medium',
})

/** A VOLUME image of its own slide: one series, one container */
function volumeImage(
  seriesInstanceUID: string,
  containerIdentifier?: string,
  specimenDescriptions?: ReturnType<typeof embeddedIn>,
): dmv.metadata.VLWholeSlideMicroscopyImage {
  return {
    SeriesInstanceUID: seriesInstanceUID,
    ContainerIdentifier: containerIdentifier,
    FrameOfReferenceUID: `2.25.${seriesInstanceUID}`,
    ImageType: ['ORIGINAL', 'PRIMARY', 'VOLUME', 'NONE'],
    OpticalPathSequence: [{ OpticalPathIdentifier: '1' }],
    SamplesPerPixel: 3,
    PhotometricInterpretation: 'RGB',
    SpecimenDescriptionSequence: specimenDescriptions,
  } as unknown as dmv.metadata.VLWholeSlideMicroscopyImage
}

function containersOf(
  images: dmv.metadata.VLWholeSlideMicroscopyImage[][],
): Array<string | undefined> {
  return createSlides(images).map((slide) => slide.containerIdentifier)
}

describe('createSlides', () => {
  it('orders numeric Container Identifiers by value', () => {
    expect(
      containersOf([
        [volumeImage('1.1', '10')],
        [volumeImage('1.2', '9')],
        [volumeImage('1.3', '100')],
      ]),
    ).toEqual(['9', '10', '100'])
  })

  it('orders TCGA-style Container Identifiers as text', () => {
    const ts1 = [volumeImage('1.1', 'TCGA-55-8207-01A-01-TS1')]
    const dx1 = [volumeImage('1.2', 'TCGA-55-8207-01Z-00-DX1')]
    const bs1 = [volumeImage('1.3', 'TCGA-55-8207-01A-01-BS1')]
    const expected = [
      'TCGA-55-8207-01A-01-BS1',
      'TCGA-55-8207-01A-01-TS1',
      'TCGA-55-8207-01Z-00-DX1',
    ]
    expect(containersOf([ts1, dx1, bs1])).toEqual(expected)
    expect(containersOf([dx1, bs1, ts1])).toEqual(expected)
  })

  it('puts paraffin-embedded slides before frozen sections', () => {
    const ts1 = [volumeImage('1.1', 'TCGA-55-8207-01A-01-TS1', FROZEN)]
    const dx1 = [volumeImage('1.2', 'TCGA-55-8207-01Z-00-DX1', PARAFFIN)]
    const bs1 = [volumeImage('1.3', 'TCGA-55-8207-01A-01-BS1', FROZEN)]
    const expected = [
      'TCGA-55-8207-01Z-00-DX1',
      'TCGA-55-8207-01A-01-BS1',
      'TCGA-55-8207-01A-01-TS1',
    ]
    expect(containersOf([ts1, dx1, bs1])).toEqual(expected)
    expect(containersOf([bs1, ts1, dx1])).toEqual(expected)
  })

  it('puts paraffin-embedded slides before slides without specimen details', () => {
    expect(
      containersOf([
        [volumeImage('1.1', 'A1')],
        [volumeImage('1.2', 'B1', PARAFFIN)],
        [volumeImage('1.3', 'A2', FROZEN)],
      ]),
    ).toEqual(['B1', 'A1', 'A2'])
  })

  it('recognizes paraffin named by code meaning or text', () => {
    const byMeaning = embeddedIn({ code: '999', meaning: 'Paraffin' })
    const byText = embeddedIn({ meaning: 'paraffin wax', text: true })
    expect(
      containersOf([
        [volumeImage('1.1', 'A1')],
        [volumeImage('1.2', 'A3', byMeaning)],
        [volumeImage('1.3', 'A2', byText)],
      ]),
    ).toEqual(['A2', 'A3', 'A1'])
  })

  it('compares digit runs inside Container Identifiers as numbers', () => {
    expect(
      containersOf([
        [volumeImage('1.1', 'S10')],
        [volumeImage('1.2', 'S2')],
        [volumeImage('1.3', '3')],
      ]),
    ).toEqual(['3', 'S2', 'S10'])
  })

  it.each([
    [['1.10', '1.5', '1.5a']],
    [['200', '1e5', '1f']],
    [['007', '7', '7a', '10']],
  ])('sorts %j the same from every input order', (ids) => {
    const permutations = (items: string[]): string[][] =>
      items.length <= 1
        ? [items]
        : items.flatMap((item, index) =>
            permutations(items.filter((_, other) => other !== index)).map(
              (rest) => [item, ...rest],
            ),
          )
    const orders = permutations(ids).map((order) =>
      containersOf(
        order.map((id) => [volumeImage(`1.${ids.indexOf(id)}`, id)]),
      ).join(' '),
    )
    expect(new Set(orders).size).toBe(1)
  })

  it('puts slides without a Container Identifier last', () => {
    expect(
      containersOf([
        [volumeImage('1.1')],
        [volumeImage('1.2', 'B')],
        [volumeImage('1.3', '')],
        [volumeImage('1.4', 'A')],
      ]),
    ).toEqual(['A', 'B', undefined, ''])
  })

  it('breaks ties by Series Instance UID, whatever the input order', () => {
    const first = [volumeImage('1.2.1', 'SAME')]
    const second = [volumeImage('1.2.2', 'SAME')]
    const uidsOf = (
      images: dmv.metadata.VLWholeSlideMicroscopyImage[][],
    ): string[] =>
      createSlides(images).map((slide) => slide.seriesInstanceUIDs[0])
    expect(uidsOf([second, first])).toEqual(['1.2.1', '1.2.2'])
    expect(uidsOf([first, second])).toEqual(['1.2.1', '1.2.2'])
  })
})
