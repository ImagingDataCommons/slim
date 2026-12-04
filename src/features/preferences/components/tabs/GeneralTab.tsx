import type * as React from 'react'

import type { IconName } from '../../../../components/ui/icon'
import { SegmentedControl } from '../../../../components/ui/segmented'
import { Switch } from '../../../../components/ui/switch'
import type { Theme } from '../../../../contexts/ThemeContext'
import {
  formatShortcutKeys,
  getShortcut,
} from '../../../../utils/keyboardShortcuts'
import {
  shortcutForTool,
  TOOLBAR_TOOL_ICONS,
  type ToolbarTool,
} from '../../../viewer/utils/toolbarTools'
import type { UserPreferences } from '../../utils/preferences'
import { PreferenceRow, SectionLabel } from '../PreferenceRow'
import { PreferenceTiles } from '../PreferenceTiles'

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
  icon: IconName
  label: string
  description: string
}> = [
  {
    key: 'showOverviewMap',
    icon: 'picture_in_picture',
    label: 'Overview map',
    description: 'Slide thumbnail in the bottom-right corner',
  },
  {
    key: 'showViewportInfo',
    icon: 'straighten',
    label: 'Scale and position',
    description:
      'Scale bar, magnification and cursor position in the bottom-left corner',
  },
  {
    key: 'showSlideLabel',
    icon: 'label',
    label: 'Slide name',
    description: 'Active slide name in the top-left corner',
  },
  {
    key: 'showZoomControls',
    icon: 'zoom_in',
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
      <PreferenceTiles
        columns={2}
        tiles={VIEWPORT_OVERLAYS.map(({ key, icon, label, description }) => ({
          id: key,
          icon,
          label,
          detail: description,
          checked: draft[key],
          onCheckedChange: (value: boolean) => onChange(key, value),
        }))}
      />
      <SectionLabel>Toolbar</SectionLabel>
      {deploymentTools.length === 0 ? (
        <p className="m-0 border-b border-line-soft py-3 text-12 text-ink-muted">
          This deployment shows no toolbar tools.
        </p>
      ) : (
        <PreferenceTiles
          columns={3}
          tiles={deploymentTools.map((tool) => {
            const shortcut = shortcutForTool(tool)
            return {
              id: tool,
              icon: TOOLBAR_TOOL_ICONS[tool],
              label: getShortcut(shortcut).label,
              detail: formatShortcutKeys(shortcut),
              isDetailMono: true,
              checked: !draft.hiddenToolbarTools.includes(tool),
              onCheckedChange: (value: boolean) => setToolShown(tool, value),
            }
          })}
        />
      )}
    </>
  )
}
