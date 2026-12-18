import type { IconName } from '../../../components/ui/icon'
import type { ShortcutAction } from '../../../utils/keyboardShortcuts'
import { logger } from '../../../utils/logger'

/**
 * Viewer toolbar buttons, in toolbar order. The `toolbarTools` config key
 * picks from these.
 */
export const TOOLBAR_TOOLS = [
  'select',
  'draw',
  'modify',
  'translate',
  'remove',
  'hide',
  'save',
  'goTo',
] as const

export type ToolbarTool = (typeof TOOLBAR_TOOLS)[number]

/**
 * Icon of each toolbar button, for the toolbar and Preferences. Hide shows
 * `visibility` instead while ROIs are hidden.
 */
export const TOOLBAR_TOOL_ICONS: Readonly<Record<ToolbarTool, IconName>> = {
  select: 'arrow_selector_tool',
  draw: 'polyline',
  modify: 'touch_app',
  translate: 'open_with',
  remove: 'delete',
  hide: 'visibility_off',
  save: 'save',
  goTo: 'my_location',
}

export interface ToolbarToolsConfig {
  /**
   * A list; a single name is taken as a list of one, with a warning. Null
   * is taken as unset
   */
  toolbarTools?: readonly string[] | string | null
  disableAnnotationTools?: boolean
}

export function isToolbarTool(value: unknown): value is ToolbarTool {
  return (TOOLBAR_TOOLS as readonly unknown[]).includes(value)
}

/** Known tool names of a stored list, each once */
export function sanitizeToolbarTools(
  values: readonly unknown[],
): ToolbarTool[] {
  return TOOLBAR_TOOLS.filter((tool) => values.includes(tool))
}

/**
 * Resolved tools by config, so a misconfigured list warns once however many
 * places read it (the viewer and the Preferences dialog)
 */
const resolvedTools = new WeakMap<ToolbarToolsConfig, readonly ToolbarTool[]>()

/**
 * Toolbar buttons a deployment shows, in toolbar order.
 *
 * - `toolbarTools` lists them; unknown names are ignored with a warning.
 * - A single name instead of a list is taken as a list of one, with a
 *   warning, rather than silently showing every tool.
 * - Null is taken as unset.
 * - Without it, `disableAnnotationTools: true` keeps Go to only.
 * - Otherwise every tool is shown.
 */
export function resolveToolbarTools(
  config: ToolbarToolsConfig,
): readonly ToolbarTool[] {
  let tools = resolvedTools.get(config)
  if (tools === undefined) {
    tools = readToolbarTools(config)
    resolvedTools.set(config, tools)
  }
  return tools
}

function readToolbarTools(config: ToolbarToolsConfig): readonly ToolbarTool[] {
  const { disableAnnotationTools } = config
  /** Config files write null for "use the default" */
  let toolbarTools = config.toolbarTools ?? undefined
  if (typeof toolbarTools === 'string') {
    logger.warn(
      `toolbarTools should be a list, e.g. ['${toolbarTools}']; ` +
        'taking it as a list of one tool',
    )
    toolbarTools = [toolbarTools]
  } else if (toolbarTools !== undefined && !Array.isArray(toolbarTools)) {
    logger.warn(
      'toolbarTools should be a list of tool names; showing no tools. ' +
        `Known tools: ${TOOLBAR_TOOLS.join(', ')}`,
    )
    return []
  }
  if (Array.isArray(toolbarTools)) {
    const unknownTools = toolbarTools.filter((tool) => !isToolbarTool(tool))
    if (unknownTools.length > 0) {
      logger.warn(
        `toolbarTools: ignoring unknown tool(s) ${unknownTools.join(', ')}. ` +
          `Known tools: ${TOOLBAR_TOOLS.join(', ')}`,
      )
    }
    return TOOLBAR_TOOLS.filter((tool) => toolbarTools.includes(tool))
  }
  if (disableAnnotationTools === true) return ['goTo']
  return TOOLBAR_TOOLS
}

/** The toolbar button a keyboard shortcut stands for */
const SHORTCUT_TOOLS: Readonly<Record<ShortcutAction, ToolbarTool>> = {
  select: 'select',
  draw: 'draw',
  modify: 'modify',
  translate: 'translate',
  remove: 'remove',
  toggleRoiVisibility: 'hide',
  save: 'save',
  goTo: 'goTo',
}

export function toolForShortcut(action: ShortcutAction): ToolbarTool {
  return SHORTCUT_TOOLS[action]
}

/** The keyboard shortcut of a toolbar button; each button has one */
export function shortcutForTool(tool: ToolbarTool): ShortcutAction {
  const entry = Object.entries(SHORTCUT_TOOLS).find(
    ([, shortcutTool]) => shortcutTool === tool,
  )
  if (entry === undefined) throw new Error(`No shortcut for tool "${tool}"`)
  return entry[0] as ShortcutAction
}

/**
 * The deployment's tools less the ones the user hid in Preferences. A
 * preference only takes tools away: a tool the deployment leaves out stays
 * out whatever is stored.
 */
export function withoutHiddenTools(
  deploymentTools: readonly ToolbarTool[],
  hiddenTools: readonly ToolbarTool[],
): readonly ToolbarTool[] {
  if (hiddenTools.length === 0) return deploymentTools
  return deploymentTools.filter((tool) => !hiddenTools.includes(tool))
}

/**
 * Whether the user can create ROIs. That takes Draw: without it Go to only
 * navigates, and the Annotations section is not shown empty.
 */
export function canCreateRois(tools: readonly ToolbarTool[]): boolean {
  return tools.includes('draw')
}
