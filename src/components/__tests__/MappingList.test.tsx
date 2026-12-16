import { fireEvent, render, screen } from '@testing-library/react'
import type * as dmv from 'dicom-microscopy-viewer'
import type { Mock } from 'vitest'

import MappingList, { type MappingListProps } from '../MappingList'

function makeMapping(uid: string, label: string): dmv.mapping.ParameterMapping {
  return {
    uid,
    number: 1,
    label,
    description: `Description for ${label}`,
    studyInstanceUID: '1.2',
    seriesInstanceUID: '1.2.3',
    sopInstanceUID: '1.2.3.4',
    sopInstanceUIDs: ['1.2.3.4'],
  } as dmv.mapping.ParameterMapping
}

function renderList(overrides: Partial<MappingListProps> = {}): {
  onMappingVisibilityChange: Mock
  onMappingStyleChange: Mock
} {
  const onMappingVisibilityChange = vi.fn()
  const onMappingStyleChange = vi.fn()
  const mappings = [
    makeMapping('mapping-1', 'TIL Density'),
    makeMapping('mapping-2', 'Tumor Score'),
    makeMapping('mapping-3', 'Necrosis'),
  ]
  render(
    <MappingList
      mappings={mappings}
      metadata={{
        'mapping-1': [],
        'mapping-2': [],
        'mapping-3': [],
      }}
      visibleMappingUIDs={new Set(['mapping-1'])}
      defaultMappingStyles={{
        'mapping-1': { opacity: 0.8 },
        'mapping-2': { opacity: 0.8 },
        'mapping-3': { opacity: 0.8 },
      }}
      onMappingVisibilityChange={onMappingVisibilityChange}
      onMappingStyleChange={onMappingStyleChange}
      {...overrides}
    />,
  )
  return { onMappingVisibilityChange, onMappingStyleChange }
}

describe('MappingList', () => {
  describe('BulkVisibilityControl', () => {
    it('calls onMappingVisibilityChange for each visible mapping when Hide all is clicked', () => {
      const { onMappingVisibilityChange } = renderList({
        visibleMappingUIDs: new Set(['mapping-1', 'mapping-2', 'mapping-3']),
      })
      fireEvent.click(
        screen.getByRole('button', { name: 'Hide all parametric maps' }),
      )
      expect(onMappingVisibilityChange).toHaveBeenCalledTimes(3)
      expect(onMappingVisibilityChange).toHaveBeenCalledWith({
        mappingUID: 'mapping-1',
        isVisible: false,
      })
      expect(onMappingVisibilityChange).toHaveBeenCalledWith({
        mappingUID: 'mapping-2',
        isVisible: false,
      })
      expect(onMappingVisibilityChange).toHaveBeenCalledWith({
        mappingUID: 'mapping-3',
        isVisible: false,
      })
    })

    it('disables Hide all when no mappings are visible', () => {
      renderList({ visibleMappingUIDs: new Set() })
      expect(
        screen.getByRole('button', { name: 'Show all parametric maps' }),
      ).not.toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Hide all parametric maps' }),
      ).toBeDisabled()
    })

    it('keeps BulkVisibilityControl for a single mapping', () => {
      renderList({
        mappings: [makeMapping('mapping-1', 'TIL Density')],
        metadata: { 'mapping-1': [] },
        defaultMappingStyles: { 'mapping-1': { opacity: 0.8 } },
      })
      expect(screen.getByText('1 of 1 visible')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Hide all parametric maps' }),
      ).toBeEnabled()
    })

    it('does not render BulkVisibilityControl without mappings', () => {
      renderList({ mappings: [], metadata: {}, defaultMappingStyles: {} })
      expect(
        screen.queryByRole('button', { name: 'Show all parametric maps' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('individual mapping visibility', () => {
    it('renders all mapping items', () => {
      renderList()
      expect(screen.getByText('TIL Density')).toBeInTheDocument()
      expect(screen.getByText('Tumor Score')).toBeInTheDocument()
      expect(screen.getByText('Necrosis')).toBeInTheDocument()
    })

    it('toggles individual mapping visibility', () => {
      const { onMappingVisibilityChange } = renderList()
      fireEvent.click(screen.getByRole('button', { name: 'Show TIL Density' }))
      expect(onMappingVisibilityChange).toHaveBeenCalledWith({
        mappingUID: 'mapping-1',
        isVisible: false,
      })
    })
  })
})
