import type * as React from 'react'

import { SegmentedControl } from '../../../../components/ui/segmented'
import { Switch } from '../../../../components/ui/switch'
import type { Theme } from '../../../../contexts/ThemeContext'
import {
  formatShortcutKeys,
  getShortcut,
} from '../../../../utils/keyboardShortcuts'
import {
  shortcutForTool,
  type ToolbarTool,
} from '../../../viewer/utils/toolbarTools'
import type { UserPreferences } from '../../utils/preferences'
import { PreferenceRow, SectionLabel } from '../PreferenceRow'

const THEME_OPTIONS: Array<{ value: Theme; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const VIEWPORT_OVERLAYS: Array<{
  key:
    | 'showOverviewMap'
    | 'showViewportInfo'
    | 'showSlideLabel'
    | 'showZoomControls'
  label: string
  description: string
}> = [
  {
    key: 'showOverviewMap',
    label: 'Overview map',
    description: 'Slide thumbnail in the bottom-right corner',
  },
  {
    key: 'showViewportInfo',
    label: 'Scale and position',
    description:
      'Scale bar, magnification and cursor position in the bottom-left corner',
  },
  {
    key: 'showSlideLabel',
    label: 'Slide name',
    description: 'Active slide name in the top-left corner',
  },
  {
    key: 'showZoomControls',
    label: 'Zoom controls',
    description: 'Zoom and fit buttons in the top-right corner',
  },
]

export interface GeneralTabProps {
  theme: Theme
  onThemeChange: (theme: Theme) => void
  draft: UserPreferences
  onChange: <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K],
  ) => void
  /**
   * Toolbar tools the deployment offers. Only these are listed: a preference
   * can turn one off, never add one the deployment leaves out.
   */
  deploymentTools: readonly ToolbarTool[]
  /** False where the deployment turns the worklist off */
  hasWorklist: boolean
}

export function GeneralTab({
  theme,
  onThemeChange,
  draft,
  onChange,
  deploymentTools,
  hasWorklist,
}: GeneralTabProps): React.ReactElement {
  const setToolShown = (tool: ToolbarTool, isShown: boolean): void => {
    const hidden = draft.hiddenToolbarTools.filter((item) => item !== tool)
    onChange('hiddenToolbarTools', isShown ? hidden : [...hidden, tool])
  }

  return (
    <>
      <SectionLabel>Appearance</SectionLabel>
      <div className="flex flex-col gap-2 border-b border-line-soft pb-3.5 pt-2.5">
        <div className="font-medium text-ink">Theme</div>
        <SegmentedControl
          fill
          aria-label="Theme"
          value={theme}
          onChange={onThemeChange}
          options={THEME_OPTIONS}
        />
      </div>
      {hasWorklist && (
        <>
          <SectionLabel>Worklist</SectionLabel>
          <PreferenceRow
            label="Compact rows"
            description="Show more studies per page"
          >
            {(controlProps) => (
              <Switch
                {...controlProps}
                size="lg"
                checked={draft.compactRows}
                onCheckedChange={(value) => onChange('compactRows', value)}
              />
            )}
          </PreferenceRow>
        </>
      )}
      <SectionLabel>Viewer</SectionLabel>
      {VIEWPORT_OVERLAYS.map(({ key, label, description }) => (
        <PreferenceRow key={key} label={label} description={description}>
          {(controlProps) => (
            <Switch
              {...controlProps}
              size="lg"
              checked={draft[key]}
              onCheckedChange={(value) => onChange(key, value)}
            />
          )}
        </PreferenceRow>
      ))}
      <SectionLabel>Toolbar</SectionLabel>
      {deploymentTools.length === 0 ? (
        <p className="m-0 border-b border-line-soft py-3 text-12 text-ink-muted">
          This deployment shows no toolbar tools.
        </p>
      ) : (
        deploymentTools.map((tool) => {
          const shortcut = shortcutForTool(tool)
          return (
            <PreferenceRow
              key={tool}
              label={getShortcut(shortcut).label}
              description={`Shortcut ${formatShortcutKeys(shortcut)}`}
            >
              {(controlProps) => (
                <Switch
                  {...controlProps}
                  size="lg"
                  checked={!draft.hiddenToolbarTools.includes(tool)}
                  onCheckedChange={(value) => setToolShown(tool, value)}
                />
              )}
            </PreferenceRow>
          )
        })
      )}
    </>
  )
}
