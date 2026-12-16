import { fireEvent, render, screen } from '@testing-library/react'

import { UserAvatar } from '../UserAvatar'

const PHOTO = 'https://lh3.googleusercontent.com/a/photo=s96-c'

function photo(container: HTMLElement): HTMLImageElement | null {
  return container.querySelector('img')
}

describe('UserAvatar', () => {
  it('draws the photo over the initials, without a referrer', () => {
    const { container } = render(<UserAvatar initials="AL" picture={PHOTO} />)
    expect(screen.getByText('AL')).toBeInTheDocument()
    const image = photo(container)
    expect(image).toHaveAttribute('src', PHOTO)
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(image).toHaveAttribute('alt', '')
  })

  it('keeps the initials when the photo fails, and retries a new one', () => {
    const { container, rerender } = render(
      <UserAvatar initials="AL" picture={PHOTO} />,
    )
    fireEvent.error(photo(container) as HTMLImageElement)
    expect(photo(container)).toBeNull()
    expect(screen.getByText('AL')).toBeInTheDocument()

    rerender(<UserAvatar initials="AL" picture={`${PHOTO}-2`} />)
    expect(photo(container)).toHaveAttribute('src', `${PHOTO}-2`)
  })

  it('shows initials alone without a photo', () => {
    const { container } = render(<UserAvatar initials="AL" />)
    expect(photo(container)).toBeNull()
    expect(screen.getByText('AL')).toBeInTheDocument()
  })
})
