import { applyAnnotationViewerPrefs } from '../applyAnnotationViewerPrefs'

describe('applyAnnotationViewerPrefs', () => {
  it('pushes the unit and label style to the viewer', () => {
    const volumeViewer = {
      setMeasurementUnit: vi.fn(),
      setMarkupLabelColor: vi.fn(),
      setMarkupLabelFontSize: vi.fn(),
    }
    applyAnnotationViewerPrefs(volumeViewer, {
      units: 'mm',
      markupLabelColor: '#d9453b',
      markupLabelFontSize: 13,
    })
    expect(volumeViewer.setMeasurementUnit).toHaveBeenCalledWith('mm')
    expect(volumeViewer.setMarkupLabelColor).toHaveBeenCalledWith('#d9453b')
    expect(volumeViewer.setMarkupLabelFontSize).toHaveBeenCalledWith(13)
  })
})
