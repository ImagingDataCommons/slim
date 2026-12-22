import type * as React from 'react'

/** One row of a label/value grid */
export interface KeyValueItem {
  label: string
  value: React.ReactNode
  mono?: boolean
  /**
   * DICOM attributes the value is read from, named in a tooltip on the
   * label, e.g. "Patient Name (0010,0010)" from `describeAttribute`
   */
  attributes?: readonly string[]
}

/** Adapts `{ name, value }` attributes produced by the description utils */
export function toKeyValueItems(
  attributes: ReadonlyArray<{
    name: string
    value: React.ReactNode
    sources?: readonly string[]
  }>,
): KeyValueItem[] {
  return attributes.map(({ name, value, sources }) => ({
    label: name,
    value,
    attributes: sources,
  }))
}
