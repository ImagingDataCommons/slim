/** skipcq: JS-C1003 */
import type * as dmv from 'dicom-microscopy-viewer'

import type { MeasurementUnit } from '../../preferences/utils/preferences'

type AnnotationPrefsViewer = Pick<
  dmv.viewer.VolumeImageViewer,
  'setMeasurementUnit' | 'setMarkupLabelColor' | 'setMarkupLabelFontSize'
>

/** Push measurement unit + label style into a live DMV volume viewer. */
export function applyAnnotationViewerPrefs(
  volumeViewer: AnnotationPrefsViewer,
  prefs: {
    units: MeasurementUnit
    markupLabelColor: string
    markupLabelFontSize: number
  },
): void {
  volumeViewer.setMeasurementUnit(prefs.units)
  volumeViewer.setMarkupLabelColor(prefs.markupLabelColor)
  volumeViewer.setMarkupLabelFontSize(prefs.markupLabelFontSize)
}
