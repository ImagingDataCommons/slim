/** Default slide-list preview height (see {@link SlideItem}). */
export const SLIDE_PREVIEW_HEIGHT_PX = 100

/** Fallback width when the container has not been laid out yet. */
export const SLIDE_PREVIEW_FALLBACK_WIDTH_PX = 280

export type OverviewPreviewMatrixSize = {
  TotalPixelMatrixColumns: number
  TotalPixelMatrixRows: number
}

/**
 * Scale factor for {@link OverviewImageViewer}'s `resizeFactor` so the DICOMweb
 * rendered preview extent matches the slide-list tile and the server returns a
 * reasonably sized PNG (via the viewport query param when factor &lt; 1).
 *
 * Without this, THUMBNAIL / large OVERVIEW instances keep the full-slide
 * TotalPixelMatrix extent while the rendered image is much smaller — the preview
 * shows a tiny image in a huge canvas or fails to fit (#399).
 *
 * DMV may draw the overview rotated by 90 degrees, so the factor is large
 * enough for either orientation. DMV rounds the scaled size to whole pixels.
 */
export function computeOverviewPreviewResizeFactor(
  metadata: OverviewPreviewMatrixSize,
  containerWidth: number,
  containerHeight: number,
): number {
  const cols = Number(metadata.TotalPixelMatrixColumns)
  const rows = Number(metadata.TotalPixelMatrixRows)
  if (
    !Number.isFinite(cols) ||
    !Number.isFinite(rows) ||
    cols <= 0 ||
    rows <= 0
  ) {
    return 1
  }

  const width = Math.floor(
    containerWidth > 0 ? containerWidth : SLIDE_PREVIEW_FALLBACK_WIDTH_PX,
  )
  const height = Math.floor(
    containerHeight > 0 ? containerHeight : SLIDE_PREVIEW_HEIGHT_PX,
  )
  if (width <= 0 || height <= 0) {
    return 1
  }

  return Math.min(
    1,
    Math.max(
      Math.min(width / cols, height / rows),
      Math.min(width / rows, height / cols),
    ),
  )
}
