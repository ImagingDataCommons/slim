import { act, renderHook } from '@testing-library/react'

import {
  DEFAULT_PREFERENCES,
  savePreferences,
} from '../../../preferences/utils/preferences'
import { useToolbarTools } from '../useToolbarTools'

describe('useToolbarTools', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it("narrows the deployment's tools to the ones the user kept", () => {
    const config = { toolbarTools: ['draw', 'save', 'goTo'] }
    const { result } = renderHook(() => useToolbarTools(config))
    expect(result.current).toEqual(['draw', 'save', 'goTo'])

    act(() => {
      savePreferences({
        ...DEFAULT_PREFERENCES,
        hiddenToolbarTools: ['save', 'select'],
      })
    })
    expect(result.current).toEqual(['draw', 'goTo'])
  })

  it('never shows a tool the deployment leaves out', () => {
    savePreferences({ ...DEFAULT_PREFERENCES, hiddenToolbarTools: [] })
    const config = { toolbarTools: ['goTo'] }
    const { result } = renderHook(() => useToolbarTools(config))
    expect(result.current).toEqual(['goTo'])
  })
})
