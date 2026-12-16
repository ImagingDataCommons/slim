import {
  parseServerSelection,
  SERVER_MODE_STORAGE_KEY,
  SERVER_URL_STORAGE_KEY,
  saveServerSelection,
} from '../serverSelectionStorage'

describe('parseServerSelection', () => {
  it('uses custom mode only when a URL is stored', () => {
    expect(parseServerSelection(' https://a.org/rs ', 'custom')).toEqual({
      url: 'https://a.org/rs',
      mode: 'custom',
    })
    expect(parseServerSelection('  ', 'custom')).toEqual({
      url: '',
      mode: 'default',
    })
    expect(parseServerSelection('https://a.org/rs', 'other')).toEqual({
      url: 'https://a.org/rs',
      mode: 'default',
    })
  })
})

describe('loadServerSelection / saveServerSelection', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('clears the stored URL when there is none', () => {
    window.localStorage.setItem(SERVER_URL_STORAGE_KEY, 'https://a.org/rs')
    saveServerSelection(window.localStorage, { url: '', mode: 'default' })
    expect(window.localStorage.getItem(SERVER_URL_STORAGE_KEY)).toBeNull()
    expect(window.localStorage.getItem(SERVER_MODE_STORAGE_KEY)).toBe('default')
  })
})
