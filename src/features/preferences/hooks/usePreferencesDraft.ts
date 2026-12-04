import { useCallback, useState } from 'react'

import { type Theme, useTheme } from '../../../contexts/ThemeContext'
import {
  hasTabDefaults,
  loadPreferences,
  type ResettableTab,
  savePreferences,
  type UserPreferences,
  withTabDefaults,
} from '../utils/preferences'
import type { PreferencesTab } from '../utils/preferencesTabs'

export type { PreferencesTab }

export interface UsePreferencesDraftReturn {
  activeTab: PreferencesTab
  setActiveTab: (tab: PreferencesTab) => void
  draftTheme: Theme
  setDraftTheme: (theme: Theme) => void
  draft: UserPreferences
  update: <K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K],
  ) => void
  /**
   * Restore the settings of `tab` to their defaults, the theme too on
   * General, in the draft only: Save keeps them and Cancel undoes them.
   * Returns the new draft.
   */
  resetTab: (tab: ResettableTab) => UserPreferences
  /** Whether the draft already has the defaults of `tab` */
  isTabAtDefaults: (tab: ResettableTab) => boolean
  /** Persist the draft preferences and theme */
  save: () => void
}

/**
 * Unsaved Preferences dialog state. The draft is reset from storage only
 * when the dialog transitions to open, so theme changes or re-renders while
 * it is open keep in-progress edits.
 */
export function usePreferencesDraft(
  open: boolean,
  initialTab: PreferencesTab,
): UsePreferencesDraftReturn {
  const { theme, setTheme, defaultTheme } = useTheme()
  const [activeTab, setActiveTab] = useState<PreferencesTab>(initialTab)
  const [draftTheme, setDraftTheme] = useState<Theme>(theme)
  const [draft, setDraft] = useState<UserPreferences>(loadPreferences)
  const [wasOpen, setWasOpen] = useState(open)

  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setActiveTab(initialTab)
      setDraftTheme(theme)
      setDraft(loadPreferences())
    }
  }

  const update = useCallback(
    <K extends keyof UserPreferences>(
      key: K,
      value: UserPreferences[K],
    ): void => {
      setDraft((previous) => ({ ...previous, [key]: value }))
    },
    [],
  )

  const resetTab = useCallback(
    (tab: ResettableTab): UserPreferences => {
      const next = withTabDefaults(draft, tab)
      setDraft(next)
      if (tab === 'general') setDraftTheme(defaultTheme)
      return next
    },
    [draft, defaultTheme],
  )

  const isTabAtDefaults = (tab: ResettableTab): boolean =>
    hasTabDefaults(draft, tab) &&
    (tab !== 'general' || draftTheme === defaultTheme)

  const save = useCallback((): void => {
    savePreferences(draft)
    setTheme(draftTheme)
  }, [draft, draftTheme, setTheme])

  return {
    activeTab,
    setActiveTab,
    draftTheme,
    setDraftTheme,
    draft,
    update,
    resetTab,
    isTabAtDefaults,
    save,
  }
}
