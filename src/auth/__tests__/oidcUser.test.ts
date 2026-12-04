import type { MockInstance } from 'vitest'
import NotificationMiddleware from '../../services/NotificationMiddleware'
import {
  authorizationFromUser,
  clearAuthParamsFromUrl,
  createUser,
  hashWithoutAuthResponse,
  photoUrlFrom,
  readReturnUrl,
  searchWithoutAuthResponse,
} from '../oidcUser'
import { makeProfile, makeUser } from '../testing/fakeUserManager'

describe('createUser', () => {
  let onError: MockInstance

  beforeEach(() => {
    onError = vi
      .spyOn(NotificationMiddleware, 'onError')
      .mockImplementation(vi.fn())
  })

  afterEach(() => {
    onError.mockRestore()
  })

  it('takes name and email from the profile', () => {
    expect(createUser(makeUser())).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
    })
    expect(onError).not.toHaveBeenCalled()
  })

  it('keeps the profile photo the provider gives', () => {
    const picture = 'https://lh3.googleusercontent.com/a/photo=s96-c'
    expect(createUser(makeUser({ profile: makeProfile({ picture }) }))).toEqual(
      { name: 'Ada Lovelace', email: 'ada@example.com', picture },
    )
  })

  it('reports a profile without name or email', () => {
    expect(
      createUser(makeUser({ profile: makeProfile({ email: undefined }) })),
    ).toEqual({ name: undefined, email: undefined })
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('reports a missing user', () => {
    expect(createUser(null)).toEqual({ name: undefined, email: undefined })
    expect(onError).toHaveBeenCalledTimes(1)
  })
})

describe('photoUrlFrom', () => {
  it('accepts https URLs only', () => {
    expect(photoUrlFrom('https://example.com/me.png')).toBe(
      'https://example.com/me.png',
    )
    expect(photoUrlFrom('http://example.com/me.png')).toBeUndefined()
    expect(photoUrlFrom('javascript:alert(1)')).toBeUndefined()
    expect(photoUrlFrom('data:image/png;base64,AAAA')).toBeUndefined()
    expect(photoUrlFrom('not a url')).toBeUndefined()
    expect(photoUrlFrom(42)).toBeUndefined()
    expect(photoUrlFrom(undefined)).toBeUndefined()
  })
})

describe('authorizationFromUser', () => {
  it('prefixes the token type', () => {
    expect(authorizationFromUser(makeUser({ accessToken: 'abc' }))).toBe(
      'Bearer abc',
    )
  })

  it('defaults to Bearer', () => {
    const user = makeUser({ accessToken: 'abc' })
    user.token_type = ''
    expect(authorizationFromUser(user)).toBe('Bearer abc')
  })
})

describe('readReturnUrl', () => {
  it.each([
    [{ returnUrl: '/studies/1?gcp=x' }, '/studies/1?gcp=x'],
    ['/studies/1', '/studies/1'],
    [{ returnUrl: 'https://evil.example.com/' }, undefined],
    [{ returnUrl: '//evil.example.com/' }, undefined],
    [{ returnUrl: '' }, undefined],
    [{ other: '/x' }, undefined],
    [undefined, undefined],
  ])('reads %p as %p', (state, expected) => {
    expect(readReturnUrl(makeUser({ state }))).toBe(expected)
  })
})

describe('clearAuthParamsFromUrl', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('removes authorize response parameters and the fragment', () => {
    window.history.replaceState(
      {},
      '',
      '/studies/1?code=c&state=s&session_state=x&gcp=keep#access_token=t',
    )
    clearAuthParamsFromUrl()
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/studies/1?gcp=keep',
    )
    expect(window.location.hash).toBe('')
  })

  it('keeps a fragment that is not an authorize response', () => {
    window.history.replaceState({}, '', '/studies/1?code=c&state=s#roi=2')
    clearAuthParamsFromUrl()
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#roi=2')
  })

  it('removes a fragment that carries an implicit error response', () => {
    window.history.replaceState({}, '', '/#error=login_required&state=s')
    clearAuthParamsFromUrl()
    expect(window.location.hash).toBe('')
  })
})

describe('searchWithoutAuthResponse', () => {
  it('drops the parameters of an authorize response', () => {
    expect(
      searchWithoutAuthResponse(
        '?gcp=x&code=abc&state=nonce&session_state=s&iss=i',
      ),
    ).toBe('?gcp=x')
    expect(searchWithoutAuthResponse('?access_token=t&token_type=Bearer')).toBe(
      '',
    )
  })

  it('drops the parameters of an error response', () => {
    expect(
      searchWithoutAuthResponse(
        '?gcp=x&error=access_denied&error_description=no&state=nonce',
      ),
    ).toBe('?gcp=x')
  })

  it('drops an error response without a state', () => {
    expect(searchWithoutAuthResponse('?gcp=x&error=login_required')).toBe(
      '?gcp=x',
    )
  })

  it('keeps a presentation state outside a callback', () => {
    expect(searchWithoutAuthResponse('?gcp=x&state=pr-1')).toBe(
      '?gcp=x&state=pr-1',
    )
  })
})

describe('hashWithoutAuthResponse', () => {
  it('drops an implicit response or an error, and keeps other hashes', () => {
    expect(hashWithoutAuthResponse('#access_token=t&state=s')).toBe('')
    expect(hashWithoutAuthResponse('#error=login_required')).toBe('')
    expect(hashWithoutAuthResponse('#view')).toBe('#view')
  })
})
