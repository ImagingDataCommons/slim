/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'
import type React from 'react'

import { describeAttributes } from '../utils/dicom/attributeName'

import { type KeyValueItem, SlimKeyValueGrid } from './slim/SlimKeyValueGrid'

interface ClinicalTrialProps {
  metadata: dmv.metadata.SOPClass
}

/**
 * Clinical trial information entity (Clinical Trial Subject and Clinical
 * Trial Study modules).
 */
function ClinicalTrial({ metadata }: ClinicalTrialProps): React.ReactElement {
  const items: KeyValueItem[] = []
  if (metadata.ClinicalTrialSponsorName != null) {
    items.push(
      {
        label: 'Sponsor',
        value: metadata.ClinicalTrialSponsorName,
        attributes: describeAttributes('ClinicalTrialSponsorName'),
      },
      {
        label: 'Protocol ID',
        value: metadata.ClinicalTrialProtocolID,
        attributes: describeAttributes('ClinicalTrialProtocolID'),
      },
      {
        label: 'Protocol',
        value: metadata.ClinicalTrialProtocolName,
        attributes: describeAttributes('ClinicalTrialProtocolName'),
      },
      {
        label: 'Site',
        value: metadata.ClinicalTrialSiteName,
        attributes: describeAttributes('ClinicalTrialSiteName'),
      },
    )
  }
  if (metadata.ClinicalTrialTimePointID != null) {
    items.push({
      label: 'Time point',
      value: metadata.ClinicalTrialTimePointID,
      attributes: describeAttributes('ClinicalTrialTimePointID'),
    })
  }
  return <SlimKeyValueGrid items={items} />
}

export default ClinicalTrial
