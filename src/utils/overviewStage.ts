/**
 * Smallest side, in CSS pixels, the overview is drawn at. DMV's overview
 * view cannot zoom out past the image's longest side over 256 pixels, so in
 * a smaller box OpenLayers clamps the fit and crops the slide.
 */
export const MIN_OVERVIEW_RENDER_SIDE_PX = 256

/**
 * Sizes `stage` to cover `container` at a scale where both sides are at
 * least {@link MIN_OVERVIEW_RENDER_SIDE_PX}, then shrinks it back with a
 * transform, so the whole slide fits the visible box. A box with no size
 * (a collapsed panel) leaves the stage as it was: scaled up from zero, it
 * would be enormous. Returns whether the stage was sized.
 */
export function sizeOverviewStage(
  stage: HTMLElement,
  container: HTMLElement,
): boolean {
  const width = container.clientWidth
  const height = container.clientHeight
  if (width <= 0 || height <= 0) return false
  const scale = Math.max(
    1,
    MIN_OVERVIEW_RENDER_SIDE_PX / Math.min(width, height),
  )
  stage.style.width = `${Math.ceil(width * scale)}px`
  stage.style.height = `${Math.ceil(height * scale)}px`
  stage.style.transform = `scale(${1 / scale})`
  return true
}
