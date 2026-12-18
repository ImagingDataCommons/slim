import type * as React from 'react'

import {
  groupShortcuts,
  KEYBOARD_SHORTCUTS,
  SHORTCUT_MODIFIER,
} from '../../../../utils/keyboardShortcuts'
import {
  type ToolbarTool,
  toolForShortcut,
} from '../../../viewer/utils/toolbarTools'
import { SectionLabel } from '../PreferenceRow'

function Kbd({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <kbd className="min-w-[26px] rounded-[5px] border border-b-2 border-line-input bg-panel px-[7px] py-[3px] text-center font-mono text-11.5 font-medium text-ink-body">
      {children}
    </kbd>
  )
}

export interface KeysTabProps {
  /**
   * Toolbar tools in use: the deployment's less the ones turned off. A tool
   * not in use has no working shortcut, so none is listed.
   */
  tools: readonly ToolbarTool[]
}

export function KeysTab({ tools }: KeysTabProps): React.ReactElement {
  const groups = groupShortcuts(
    KEYBOARD_SHORTCUTS.filter((shortcut) =>
      tools.includes(toolForShortcut(shortcut.action)),
    ),
  )
  if (groups.length === 0) {
    return (
      <p className="m-0 py-6 text-12.5 text-ink-muted">
        No toolbar tools are in use, so no shortcuts apply.
      </p>
    )
  }
  return (
    <>
      {groups.map(({ group, label, shortcuts }) => (
        <section key={group}>
          <SectionLabel>{label}</SectionLabel>
          {shortcuts.map((shortcut) => (
            <div
              key={shortcut.action}
              className="flex items-center border-b border-line-soft py-2.5"
            >
              <span className="flex-1 text-ink">{shortcut.label}</span>
              <span className="flex gap-1">
                <Kbd>{SHORTCUT_MODIFIER}</Kbd>
                <Kbd>{shortcut.key}</Kbd>
              </span>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}
