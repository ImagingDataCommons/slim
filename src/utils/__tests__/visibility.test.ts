import {
  computeBulkVisibility,
  getToggleTarget,
  getVisibilityState,
} from '../visibility'

describe('computeBulkVisibility', () => {
  it('ignores duplicate uids', () => {
    expect(computeBulkVisibility(['a', 'a'], [], true)).toEqual([
      { uid: 'a', isVisible: true },
    ])
  })
})

describe('getVisibilityState', () => {
  it('reports all, some or none', () => {
    expect(getVisibilityState(['a', 'b'], ['a', 'b'])).toBe('all')
    expect(getVisibilityState(['a', 'b'], new Set(['a']))).toBe('some')
    expect(getVisibilityState(['a', 'b'], ['c'])).toBe('none')
    expect(getVisibilityState([], ['a'])).toBe('none')
  })
})

describe('getToggleTarget', () => {
  it('shows everything unless all are visible', () => {
    expect(getToggleTarget('all')).toBe(false)
    expect(getToggleTarget('some')).toBe(true)
    expect(getToggleTarget('none')).toBe(true)
  })
})
