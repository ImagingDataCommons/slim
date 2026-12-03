import { logger } from '../../../../utils/logger'
import {
  canCreateRois,
  resolveToolbarTools,
  TOOLBAR_TOOLS,
  toolForShortcut,
} from '../toolbarTools'

describe('resolveToolbarTools', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows every tool by default', () => {
    expect(resolveToolbarTools({})).toEqual(TOOLBAR_TOOLS)
    expect(resolveToolbarTools({ disableAnnotationTools: false })).toEqual(
      TOOLBAR_TOOLS,
    )
  })

  it('keeps Go to only with disableAnnotationTools', () => {
    expect(resolveToolbarTools({ disableAnnotationTools: true })).toEqual([
      'goTo',
    ])
  })

  it('shows the listed tools in toolbar order', () => {
    expect(
      resolveToolbarTools({ toolbarTools: ['goTo', 'hide', 'select'] }),
    ).toEqual(['select', 'hide', 'goTo'])
  })

  it('prefers toolbarTools over disableAnnotationTools', () => {
    expect(
      resolveToolbarTools({
        toolbarTools: ['select', 'goTo'],
        disableAnnotationTools: true,
      }),
    ).toEqual(['select', 'goTo'])
  })

  it('takes a single name as a list of one, with a warning', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    expect(resolveToolbarTools({ toolbarTools: 'goTo' })).toEqual(['goTo'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("['goTo']"))
  })

  it('shows no tools, with a warning, for a value that is not a list', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    expect(
      resolveToolbarTools({
        toolbarTools: { goTo: true } as unknown as string[],
      }),
    ).toEqual([])
    expect(warn).toHaveBeenCalled()
  })

  it('takes null as unset', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    expect(resolveToolbarTools({ toolbarTools: null })).toEqual(TOOLBAR_TOOLS)
    expect(
      resolveToolbarTools({ toolbarTools: null, disableAnnotationTools: true }),
    ).toEqual(['goTo'])
    expect(warn).not.toHaveBeenCalled()
  })

  it('shows no tools for an empty list', () => {
    expect(resolveToolbarTools({ toolbarTools: [] })).toEqual([])
  })

  it('ignores unknown tools with a warning', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {})
    expect(
      resolveToolbarTools({ toolbarTools: ['goto', 'pan', 'goTo'] }),
    ).toEqual(['goTo'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('goto, pan'))
  })
})

describe('toolForShortcut', () => {
  it('maps the visibility shortcut to the Hide button', () => {
    expect(toolForShortcut('toggleRoiVisibility')).toBe('hide')
    expect(toolForShortcut('goTo')).toBe('goTo')
  })
})

describe('canCreateRois', () => {
  it('needs the Draw tool', () => {
    expect(canCreateRois(TOOLBAR_TOOLS)).toBe(true)
    expect(canCreateRois(['select', 'translate', 'goTo'])).toBe(false)
  })
})
