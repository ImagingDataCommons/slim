import { render, screen } from '@testing-library/react'

import { UserMenu } from '../UserMenu'

describe('UserMenu', () => {
  it('shows the avatar alone on a deployment without sign-in', () => {
    render(<UserMenu organization="IDC" onOpenPreferences={vi.fn()} />)
    /** Named for assistive tech, but with no visible text */
    expect(screen.getByRole('button', { name: 'Guest' })).toBeInTheDocument()
    expect(screen.queryByText('Guest')).toBeNull()
    expect(screen.queryByText('Not signed in')).toBeNull()
  })

  it('says Not signed in when there is a sign-in but no user', () => {
    render(<UserMenu onOpenPreferences={vi.fn()} onLogout={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Guest' })).toBeInTheDocument()
    expect(screen.getByText('Not signed in')).toBeInTheDocument()
  })
})
