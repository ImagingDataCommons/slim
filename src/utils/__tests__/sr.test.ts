/** skipcq: JS-C1003 */
import type * as dcmjs from 'dcmjs'

import { findContentItemsByName } from '../sr'

type ContentItem = dcmjs.sr.valueTypes.ContentItem

function item(
  CodeValue: string,
  CodingSchemeDesignator: string,
  ValueType = 'TEXT',
): ContentItem {
  return {
    ValueType,
    ConceptNameCodeSequence: [
      { CodeValue, CodingSchemeDesignator, CodeMeaning: CodeValue },
    ],
  } as ContentItem
}

describe('findContentItemsByName', () => {
  const nested = {
    ...item('125007', 'DCM', 'CONTAINER'),
    ContentSequence: [item('121071', 'DCM')],
  } as ContentItem

  it('does not search nested content', () => {
    expect(
      findContentItemsByName({
        content: [nested],
        name: { CodeValue: '121071', CodingSchemeDesignator: 'DCM' },
      }),
    ).toEqual([])
  })
})
