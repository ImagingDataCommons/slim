import type * as React from 'react'
import { useId } from 'react'

import { Icon, type IconName } from '../../../components/ui/icon'
import { Switch } from '../../../components/ui/switch'
import { cn } from '../../../lib/utils'

export interface PreferenceTile {
  id: string
  icon: IconName
  label: string
  /** Line under the label: what the switch shows, or its shortcut */
  detail: string
  /** Sets `detail` in monospace, as for a shortcut */
  isDetailMono?: boolean
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

/** Columns at the widest; fewer as the dialog narrows, down to one */
const GRID_COLUMNS = {
  2: 'grid-cols-1 @md:grid-cols-2',
  3: 'grid-cols-1 @sm:grid-cols-2 @2xl:grid-cols-3',
} as const

export interface PreferenceTilesProps {
  tiles: readonly PreferenceTile[]
  columns: keyof typeof GRID_COLUMNS
}

function Tile({ tile }: { tile: PreferenceTile }): React.ReactElement {
  const detailId = useId()
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-line px-3 py-2">
      <Icon
        name={tile.icon}
        size={18}
        aria-hidden
        className={cn(
          'flex-none',
          tile.checked ? 'text-ink-secondary' : 'text-ink-fainter',
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-13 font-medium text-ink">
          {tile.label}
        </span>
        <span
          id={detailId}
          className={cn(
            'text-ink-muted',
            tile.isDetailMono === true ? 'font-mono text-11' : 'text-12',
          )}
        >
          {tile.detail}
        </span>
      </span>
      <Switch
        aria-label={tile.label}
        aria-describedby={detailId}
        checked={tile.checked}
        onCheckedChange={tile.onCheckedChange}
      />
    </div>
  )
}

/**
 * On/off preferences as tiles, as many to a row as the dialog's width
 * allows, so a list of switches takes a few rows instead of one each.
 */
export function PreferenceTiles({
  tiles,
  columns,
}: PreferenceTilesProps): React.ReactElement {
  return (
    <div className="@container border-b border-line-soft py-3">
      <div className={cn('grid gap-2', GRID_COLUMNS[columns])}>
        {tiles.map((tile) => (
          <Tile key={tile.id} tile={tile} />
        ))}
      </div>
    </div>
  )
}
