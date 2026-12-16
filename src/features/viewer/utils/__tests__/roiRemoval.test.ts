import { planRoiRemoval } from '../roiRemoval'

describe('planRoiRemoval', () => {
  it('removes every visible ROI when nothing is selected', () => {
    const plan = planRoiRemoval(new Set(), new Set(['a', 'c']))
    expect(plan.scope).toBe('visible')
    expect(plan.removedUIDs).toEqual(['a', 'c'])
    expect(plan.visibleRoiUIDs).toEqual(new Set())
  })

  it('does not mutate the inputs', () => {
    const selected = new Set(['a'])
    const visible = new Set(['a', 'b'])
    planRoiRemoval(selected, visible)
    expect(selected).toEqual(new Set(['a']))
    expect(visible).toEqual(new Set(['a', 'b']))
  })
})
