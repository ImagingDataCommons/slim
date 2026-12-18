/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'
import type React from 'react'
import { describeAttributes } from '../utils/dicom/attributeName'
import { formatPersonName, formatStudyDateTime } from '../utils/displayFormat'
import type { KeyValueItem } from '../utils/keyValue'
import { SlimKeyValueGrid } from './slim/SlimKeyValueGrid'

export interface StudyProps {
  metadata: dmv.metadata.Study | dmv.metadata.SOPClass
}

/**
 * Study information entity: common study-level attributes of the contained
 * slide microscopy images.
 */
function Study({ metadata }: StudyProps): React.ReactElement {
  const description = metadata.StudyDescription
  const items: KeyValueItem[] = [
    {
      label: 'Study ID',
      value: metadata.StudyID,
      attributes: describeAttributes('StudyID'),
    },
    {
      label: 'Accession #',
      value: metadata.AccessionNumber,
      attributes: describeAttributes('AccessionNumber'),
    },
    {
      label: 'Date',
      value: formatStudyDateTime(metadata.StudyDate, metadata.StudyTime),
      attributes: describeAttributes('StudyDate', 'StudyTime'),
    },
    {
      label: 'Referring',
      value: formatPersonName(metadata.ReferringPhysicianName),
      attributes: describeAttributes('ReferringPhysicianName'),
    },
    ...(description !== undefined && description !== ''
      ? [
          {
            label: 'Description',
            value: description,
            attributes: describeAttributes('StudyDescription'),
          },
        ]
      : []),
  ]
  return <SlimKeyValueGrid items={items} />
}

export default Study
