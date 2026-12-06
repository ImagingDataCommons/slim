/**
 * Conversion of DICOM CIELab values to sRGB.
 *
 * DICOM encodes CIELab values in the ICC Profile Connection Space, relative
 * to the D50 illuminant (PS3.3 C.10.7.1.1). The white point of sRGB is D65,
 * so the conversion adapts XYZ from D50 to D65 with the linear Bradford
 * transform before it converts XYZ to sRGB. DCMTK, highdicom and dcmjs 1.x
 * convert the same way; dcmjs 0.x treated the values as relative to D65.
 *
 * The constants are those of dcmjs 1.x (`Colors.dicomlab2RGB`), which
 * dicom-microscopy-viewer uses for the colors it draws, so a color that Slim
 * shows matches the drawn color.
 */

/** D50 white point from the CIE x,y chromaticities, as in dcmjs 1.x */
const D50_WHITE_POINT_XYZ: readonly [number, number, number] = [
  0.3457 / 0.3585,
  1.0,
  (1.0 - 0.3457 - 0.3585) / 0.3585,
]

/** Lab components from the 16-bit unsigned DICOM encoding */
export const dicomLabToLab = (
  dicomLab: readonly number[],
): [number, number, number] => [
  (dicomLab[0] * 100.0) / 65535.0,
  (dicomLab[1] * 255.0) / 65535.0 - 128,
  (dicomLab[2] * 255.0) / 65535.0 - 128,
]

const labfInv = (n: number): number =>
  n > 6.0 / 29.0 ? n * n * n : (116.0 * n - 16.0) / (24389.0 / 27.0)

/** sRGB transfer function, linear to gamma-encoded */
const gammaCorrection = (n: number): number =>
  n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055

const clamp01 = (n: number): number => Math.min(1.0, Math.max(0.0, n))

/** CIELab relative to D50 to CIE XYZ relative to D50 */
const labToXyzD50 = (lab: readonly number[]): [number, number, number] => {
  const fy = (lab[0] + 16) / 116
  const fx = fy + lab[1] / 500
  const fz = fy - lab[2] / 200
  return [
    D50_WHITE_POINT_XYZ[0] * labfInv(fx),
    D50_WHITE_POINT_XYZ[1] * labfInv(fy),
    D50_WHITE_POINT_XYZ[2] * labfInv(fz),
  ]
}

/** CIE XYZ relative to D50 to sRGB in [0, 1], clipped to the sRGB gamut */
const xyzD50ToRgb = (xyz: readonly number[]): [number, number, number] => {
  const [x50, y50, z50] = xyz

  /** Chromatic adaptation from D50 to D65 (linear Bradford) */
  const x65 =
    0.955473421488075 * x50 -
    0.02309845494876471 * y50 +
    0.06325924320057072 * z50
  const y65 =
    -0.0283697093338637 * x50 +
    1.0099953980813041 * y50 +
    0.021041441191917323 * z50
  const z65 =
    0.012314014864481998 * x50 -
    0.020507649298898964 * y50 +
    1.330365926242124 * z50

  /** CIE XYZ (D65) to linear sRGB */
  const red =
    (12831.0 / 3959.0) * x65 - (329.0 / 214.0) * y65 - (1974.0 / 3959.0) * z65
  const green =
    (-851781.0 / 878810.0) * x65 +
    (1648619.0 / 878810.0) * y65 +
    (36519.0 / 878810.0) * z65
  const blue =
    (705.0 / 12673.0) * x65 - (2585.0 / 12673.0) * y65 + (705.0 / 667.0) * z65

  return [
    gammaCorrection(clamp01(red)),
    gammaCorrection(clamp01(green)),
    gammaCorrection(clamp01(blue)),
  ]
}

/**
 * sRGB in [0, 1] of a DICOM CIELab value (for example
 * RecommendedDisplayCIELabValue), with the same result as
 * `dcmjs.data.Colors.dicomlab2RGB` of dcmjs 1.x.
 */
export const dicomLabToRgb = (
  dicomLab: readonly number[],
): [number, number, number] => xyzD50ToRgb(labToXyzD50(dicomLabToLab(dicomLab)))

/**
 * 8-bit sRGB of a DICOM CIELab value, rounded and clamped to [0, 255] the
 * same way as dicom-microscopy-viewer.
 */
export const dicomLabToRgb8 = (
  dicomLab: readonly number[],
): [number, number, number] => {
  const rgb = dicomLabToRgb(dicomLab)
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * 255))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * 255))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * 255))),
  ]
}
