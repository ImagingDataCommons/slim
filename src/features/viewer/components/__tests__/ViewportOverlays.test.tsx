import { render, screen } from '@testing-library/react'

import {
  ViewportOverlays,
  type ViewportOverlaysProps,
} from '../ViewportOverlays'

function renderOverlays(props: Partial<ViewportOverlaysProps> = {}): void {
  render(
    <ViewportOverlays
      getMap={() => undefined}
      slideId="SLIDE-1"
      slideDescription="H&E"
      {...props}
    />,
  )
}

describe('ViewportOverlays', () => {
  it('shows the slide name, zoom controls and scale card by default', () => {
    renderOverlays()
    expect(screen.getByText('SLIDE-1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Fit to view' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/x — · y —/)).toBeInTheDocument()
  })
})
