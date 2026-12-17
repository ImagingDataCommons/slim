import { describe, expect, it } from 'vitest'

import { toFiniteNumber } from '../numbers'

describe('toFiniteNumber', () => {
  it('rejects empty, non-numeric, and non-finite values', () => {
    expect(toFiniteNumber('')).toBeUndefined()
    expect(toFiniteNumber('  ')).toBeUndefined()
    expect(toFiniteNumber('x')).toBeUndefined()
    expect(toFiniteNumber(Number.NaN)).toBeUndefined()
    expect(toFiniteNumber(Number.POSITIVE_INFINITY)).toBeUndefined()
    expect(toFiniteNumber(null)).toBeUndefined()
    expect(toFiniteNumber(undefined)).toBeUndefined()
  })
})
