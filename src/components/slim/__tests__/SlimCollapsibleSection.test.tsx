import { fireEvent, render, screen } from '@testing-library/react'

import { SlimCollapsibleSection } from '../SlimCollapsibleSection'

function contentOf(text: string): HTMLElement {
  return screen.getByText(text).closest('[data-state]') as HTMLElement
}

describe('SlimCollapsibleSection', () => {
  it('slides its content open and shut', () => {
    render(
      <SlimCollapsibleSection title="Patient">
        <p>Name</p>
      </SlimCollapsibleSection>,
    )
    expect(contentOf('Name')).toHaveClass(
      'data-[state=open]:animate-collapsible-down',
      'data-[state=closed]:animate-collapsible-up',
      'motion-reduce:animate-none',
    )
  })

  it('turns the chevron instead of swapping it', () => {
    render(
      <SlimCollapsibleSection title="Study">
        <p>Date</p>
      </SlimCollapsibleSection>,
    )
    const trigger = screen.getByRole('button', { name: 'Study' })
    const chevron = trigger.querySelector('svg')
    expect(chevron).toHaveClass('rotate-90')
    fireEvent.click(trigger)
    expect(trigger.querySelector('svg')).toBe(chevron)
    expect(chevron).not.toHaveClass('rotate-90')
  })

  it('keeps kept content mounted but inert while closed', () => {
    render(
      <SlimCollapsibleSection title="Slide label" keepMounted>
        <p>Label</p>
      </SlimCollapsibleSection>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Slide label' }))
    const content = contentOf('Label')
    expect(content).toHaveAttribute('data-state', 'closed')
    expect(content).toHaveAttribute('inert')
    expect(content).toHaveClass('data-[state=closed]:grid-rows-[0fr]')

    fireEvent.click(screen.getByRole('button', { name: 'Slide label' }))
    expect(contentOf('Label')).not.toHaveAttribute('inert')
  })
})
