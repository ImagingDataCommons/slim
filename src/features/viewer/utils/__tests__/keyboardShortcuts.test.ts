import { isShortcutEnabled, shortcutForKeyEvent } from '../keyboardShortcuts'

const keyEvent = (
  overrides: Partial<Parameters<typeof shortcutForKeyEvent>[0]>,
) => ({
  key: '',
  code: '',
  altKey: false,
  target: document.body,
  ...overrides,
})

describe('shortcutForKeyEvent', () => {
  it('ignores Alt shortcuts while typing in a field', () => {
    for (const tag of ['input', 'textarea', 'select']) {
      const target = document.createElement(tag)
      expect(
        shortcutForKeyEvent(keyEvent({ code: 'KeyD', altKey: true, target })),
      ).toBeUndefined()
    }
  })

  it('treats a null target like the page', () => {
    expect(
      shortcutForKeyEvent(
        keyEvent({ code: 'KeyG', altKey: true, target: null }),
      ),
    ).toBe('goTo')
  })
})

describe('isShortcutEnabled', () => {
  it('follows the tools shown, Hide included', () => {
    const tools = ['select', 'hide'] as const
    expect(isShortcutEnabled('toggleRoiVisibility', tools)).toBe(true)
    expect(isShortcutEnabled('select', tools)).toBe(true)
    expect(isShortcutEnabled('goTo', tools)).toBe(false)
    expect(isShortcutEnabled('draw', tools)).toBe(false)
    expect(isShortcutEnabled('cancel', [])).toBe(true)
  })
})
