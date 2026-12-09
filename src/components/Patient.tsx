/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'
import type React from 'react'
import { describeAttributes } from '../utils/dicom/attributeName'
import {
  formatAdmittingDiagnoses,
  formatDisplayDate,
  formatPatientSpeciesCodeSequence,
  formatPersonName,
  formatSex,
} from '../utils/displayFormat'
import type { KeyValueItem } from '../utils/keyValue'
import { SlimKeyValueGrid } from './slim/SlimKeyValueGrid'

export interface PatientProps {
  metadata: dmv.metadata.Study | dmv.metadata.SOPClass
}

/**
 * Patient information entity: study-level, patient-related attributes of the
 * contained slide microscopy images.
 */
function Patient({ metadata }: PatientProps): React.ReactElement {
  const species = formatPatientSpeciesCodeSequence(
    metadata.PatientSpeciesCodeSequence,
  )
  /** Spread copies the own dataset attributes, including non-standard keys */
  const admittingDiagnosis = formatAdmittingDiagnoses({ ...metadata })
  const age = metadata.PatientAge
  const items: KeyValueItem[] = [
    {
      label: 'Name',
      value: formatPersonName(metadata.PatientName),
      attributes: describeAttributes('PatientName'),
    },
    {
      label: 'Patient ID',
      value: metadata.PatientID,
      attributes: describeAttributes('PatientID'),
    },
    {
      label: 'Birth date',
      value: formatDisplayDate(metadata.PatientBirthDate),
      attributes: describeAttributes('PatientBirthDate'),
    },
    {
      label: 'Sex',
      value: formatSex(metadata.PatientSex),
      attributes: describeAttributes('PatientSex'),
    },
    ...(age !== undefined && age !== ''
      ? [
          {
            label: 'Age',
            value: age,
            attributes: describeAttributes('PatientAge'),
          },
        ]
      : []),
    ...(species !== undefined
      ? [
          {
            label: 'Species',
            value: species,
            attributes: describeAttributes('PatientSpeciesCodeSequence'),
          },
        ]
      : []),
    ...(admittingDiagnosis !== undefined
      ? [
          {
            label: 'Diagnosis',
            value: admittingDiagnosis,
            attributes: describeAttributes(
              'AdmittingDiagnosesDescription',
              'AdmittingDiagnosesCodeSequence',
            ),
          },
        ]
      : []),
  ]
  return <SlimKeyValueGrid items={items} />
}

export default Patient
