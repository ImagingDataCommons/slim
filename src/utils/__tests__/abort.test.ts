import { isAbortError } from '../abort'

describe('isAbortError', () => {
  it('rejects other errors and non-errors', () => {
    expect(isAbortError(new Error('boom'))).toBe(false)
    expect(isAbortError(Object.assign(new Error('x'), { status: 400 }))).toBe(
      false,
    )
    expect(isAbortError(null)).toBe(false)
    expect(isAbortError({})).toBe(false)
    expect(isAbortError('AbortError')).toBe(false)
  })
})
