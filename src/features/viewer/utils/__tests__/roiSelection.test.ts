import { nextSelectedRoiUIDs } from '../roiSelection'

describe('nextSelectedRoiUIDs', () => {
  it('adds the clicked ROI on Shift-click without mutating the input', () => {
    const current = new Set(['a'])
    expect([...nextSelectedRoiUIDs(current, 'b', true)]).toEqual(['a', 'b'])
    expect([...current]).toEqual(['a'])
  })
})
