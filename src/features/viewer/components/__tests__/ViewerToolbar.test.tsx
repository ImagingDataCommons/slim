import { render, screen } from '@testing-library/react'

import { Icon } from '../../../../components/ui/icon'

import { TOOLBAR_TOOLS, type ToolbarTool } from '../../utils/toolbarTools'
import { ViewerToolbar } from '../ViewerToolbar'

function renderToolbar(
  toolbarTools: readonly ToolbarTool[] = TOOLBAR_TOOLS,
  variant: 'desktop' | 'overlay' = 'desktop',
): void {
  render(
    <ViewerToolbar
      isLeftPanelOpen
      onToggleLeftPanel={vi.fn()}
      isRightPanelOpen
      onToggleRightPanel={vi.fn()}
      toolbarTools={toolbarTools}
      variant={variant}
      activeTool="draw"
      areRoisHidden={false}
      onSelect={vi.fn()}
      onDraw={vi.fn()}
      onModify={vi.fn()}
      onTranslate={vi.fn()}
      onRemove={vi.fn()}
      onToggleRoiVisibility={vi.fn()}
      onSave={vi.fn()}
      onGoTo={vi.fn()}
    />,
  )
}

describe('ViewerToolbar', () => {
  it('shows the keyboard shortcut of each tool in its tooltip', () => {
    renderToolbar()
    const tooltips = {
      Select: 'Select ROI [Alt+A]',
      Draw: 'Draw ROI [Alt+D]',
      Modify: 'Modify ROIs [Alt+M]',
      Translate: 'Translate ROIs [Alt+T]',
      Remove: 'Remove selected ROI [Alt+R]',
      Hide: 'Show / hide ROIs [Alt+V]',
      Save: 'Save ROIs [Alt+S]',
      'Go to': 'Go to position [Alt+G]',
    }
    for (const [label, tooltip] of Object.entries(tooltips)) {
      expect(screen.getByRole('button', { name: label })).toHaveAttribute(
        'title',
        tooltip,
      )
    }
  })

  it('shows only the configured tools, in toolbar order', () => {
    renderToolbar(['goTo', 'hide', 'select'])
    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
      .filter((name) => !name?.startsWith('Toggle'))
    expect(names).toEqual(['Select', 'Hide', 'Go to'])
  })

  it('leaves Go to out when it is not configured', () => {
    renderToolbar(['select'])
    expect(screen.queryByRole('button', { name: 'Go to' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument()
  })

  it('shows no tools, only the panel toggles, with an empty list', () => {
    renderToolbar([])
    expect(
      screen
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Toggle study panel', 'Toggle slide panel'])
  })

  it('hides the overlay tool menu and Go to when neither is configured', () => {
    renderToolbar([], 'overlay')
    expect(
      screen.queryByRole('button', { name: 'Annotation tools' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: 'Go to' })).toBeNull()
  })

  it('shows a configured tool on the overlay menu, not Draw', () => {
    renderToolbar(['select', 'hide'], 'overlay')
    const trigger = screen.getByRole('button', { name: 'Annotation tools' })
    const { container } = render(<Icon name="arrow_selector_tool" />)
    expect(trigger.querySelector('svg')?.getAttribute('class')).toBe(
      container.querySelector('svg')?.getAttribute('class'),
    )
  })

  it('marks the active tool as pressed', () => {
    renderToolbar()
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Modify' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})
