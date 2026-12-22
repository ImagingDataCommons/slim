import { useMemo } from 'react'

import { usePreferences } from '../../preferences/hooks/usePreferences'
import {
  resolveToolbarTools,
  type ToolbarTool,
  type ToolbarToolsConfig,
  withoutHiddenTools,
} from '../utils/toolbarTools'

/**
 * Toolbar buttons the viewer shows: the deployment's `toolbarTools`, less
 * the ones the user turned off in Preferences. Their keyboard shortcuts
 * follow the same list.
 */
export function useToolbarTools(
  config: ToolbarToolsConfig,
): readonly ToolbarTool[] {
  const { hiddenToolbarTools } = usePreferences()
  const deploymentTools = resolveToolbarTools(config)
  /** One list per change, as the viewer's effects depend on it */
  return useMemo(
    () => withoutHiddenTools(deploymentTools, hiddenToolbarTools),
    [deploymentTools, hiddenToolbarTools],
  )
}
