import { isAbortError } from '../abort'

describe('isAbortError', () => {
  it('recognizes the reason of an aborted signal', () => {
    const controller = new AbortController()
    controller.abort()
    expect(isAbortError(controller.signal.reason)).toBe(true)
  })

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
