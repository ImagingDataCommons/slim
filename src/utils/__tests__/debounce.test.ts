import { debounce } from '../debounce'

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('restarts the wait on every call', () => {
    const fn = vi.fn()
    const debounced = debounce(fn, 100)
    debounced('a')
    vi.advanceTimersByTime(80)
    debounced('b')
    vi.advanceTimersByTime(80)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(20)
    expect(fn).toHaveBeenCalledWith('b')
  })

  it('with leading + trailing, a burst fires at both edges', () => {
    const fn = vi.fn()
    const debounced = debounce(fn, 0, { leading: true, trailing: true })
    debounced(1)
    debounced(2)
    debounced(3)
    expect(fn.mock.calls).toEqual([[1]])
    vi.runAllTimers()
    expect(fn.mock.calls).toEqual([[1], [3]])
    debounced(4)
    expect(fn.mock.calls).toEqual([[1], [3], [4]])
  })
})
