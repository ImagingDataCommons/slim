import { render, screen } from '@testing-library/react'

import { VisibilityToggleButton } from '../VisibilityToggleButton'

describe('VisibilityToggleButton', () => {
  it('exposes the visibility as a pressed state under a stable name', () => {
    const { rerender } = render(
      <VisibilityToggleButton label="Nuclei" isVisible onChange={vi.fn()} />,
    )
    const button = screen.getByRole('button', { name: 'Show Nuclei' })
    expect(button).toHaveAttribute('aria-pressed', 'true')

    rerender(
      <VisibilityToggleButton
        label="Nuclei"
        isVisible={false}
        onChange={vi.fn()}
      />,
    )
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })
})
