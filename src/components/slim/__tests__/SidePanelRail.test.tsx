import { render, screen } from '@testing-library/react'

import { SidePanelRail } from '../SidePanelRail'

function renderRail(side: 'left' | 'right', isOpen: boolean): HTMLElement {
  render(
    <SidePanelRail side={side} isOpen={isOpen}>
      <aside aria-label="Panel">
        <button type="button">Inside</button>
      </aside>
    </SidePanelRail>,
  )
  return screen.getByText('Inside').closest('[data-state]') as HTMLElement
}

describe('SidePanelRail', () => {
  it('is as wide as its panel while open', () => {
    const rail = renderRail('left', true)
    expect(rail).toHaveAttribute('data-state', 'open')
    expect(rail).toHaveClass('w-sidebar')
    expect(rail).not.toHaveAttribute('inert')
    expect(screen.getByRole('complementary', { name: 'Panel' })).toBeVisible()
  })

  it('shrinks to nothing and turns inert while closed, keeping the panel', () => {
    const rail = renderRail('right', false)
    expect(rail).toHaveAttribute('data-state', 'closed')
    expect(rail).toHaveClass('w-0', 'invisible')
    expect(rail).toHaveAttribute('inert')
    expect(screen.getByText('Inside')).toBeInTheDocument()
  })

  it('anchors the left panel to its outer edge, so it slides out leftward', () => {
    expect(renderRail('left', true)).toHaveClass('justify-end')
  })

  it('animates width only when motion is allowed', () => {
    expect(renderRail('right', true)).toHaveClass(
      'transition-[width,visibility]',
      'motion-reduce:transition-none',
    )
  })
})
