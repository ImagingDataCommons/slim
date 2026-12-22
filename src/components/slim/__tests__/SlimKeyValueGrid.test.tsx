import { act, fireEvent, render, screen } from '@testing-library/react'

import { TooltipProvider } from '../../ui/tooltip'
import { SlimKeyValueGrid } from '../SlimKeyValueGrid'

const renderGrid = () =>
  render(
    <TooltipProvider>
      <SlimKeyValueGrid
        items={[
          {
            label: 'Date',
            value: '23 Dec 2024',
            attributes: ['Study Date (0008,0020)', 'Study Time (0008,0030)'],
          },
          { label: 'Notes', value: 'Typed in by hand' },
        ]}
      />
    </TooltipProvider>,
  )

describe('SlimKeyValueGrid', () => {
  it('names the DICOM attributes of a value on its label', () => {
    renderGrid()
    act(() => {
      fireEvent.focus(screen.getByText('Date'))
    })
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'Study Date (0008,0020)Study Time (0008,0030)',
    )
  })

  it('opens nothing from the value, or from a label without attributes', () => {
    renderGrid()
    act(() => {
      fireEvent.focus(screen.getByText('23 Dec 2024'))
      fireEvent.focus(screen.getByText('Notes'))
    })
    expect(screen.queryByRole('tooltip')).toBeNull()
    /** Only labels that name attributes look like they can be hovered */
    expect(screen.getByText('Date')).toHaveClass('cursor-help')
    expect(screen.getByText('Notes')).not.toHaveClass('cursor-help')
  })
})
