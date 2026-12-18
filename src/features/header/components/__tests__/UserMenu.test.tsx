import { fireEvent, render, screen } from '@testing-library/react'

import { UserMenu } from '../UserMenu'

/** Open the menu from its trigger, named `name` for assistive tech */
function openMenu(name: string): HTMLElement {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'Enter' })
  return screen.getByRole('menu')
}

describe('UserMenu', () => {
  it('shows the avatar alone on a deployment without sign-in', () => {
    render(<UserMenu organization="IDC" onOpenPreferences={vi.fn()} />)
    /** Named for assistive tech, but with no visible text */
    expect(screen.getByRole('button', { name: 'Guest' })).toBeInTheDocument()
    expect(screen.queryByText('Guest')).toBeNull()
    expect(screen.queryByText('Not signed in')).toBeNull()
  })

  it('names the organization in the menu of a deployment without sign-in', () => {
    render(
      <UserMenu organization="Pathology Lab" onOpenPreferences={vi.fn()} />,
    )
    const menu = openMenu('Guest')
    expect(menu).toHaveTextContent('Pathology Lab')
    expect(menu).not.toHaveTextContent('Guest')
    expect(menu).not.toHaveTextContent('Not signed in')
  })

  it('has no menu header without sign-in or organization', () => {
    render(<UserMenu onOpenPreferences={vi.fn()} />)
    const menu = openMenu('Guest')
    expect(menu.firstElementChild).toHaveRole('menuitem')
  })

  it('says Not signed in when there is a sign-in but no user', () => {
    render(<UserMenu onOpenPreferences={vi.fn()} onLogout={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Guest' })).toBeInTheDocument()
    expect(screen.getByText('Not signed in')).toBeInTheDocument()
  })
})
