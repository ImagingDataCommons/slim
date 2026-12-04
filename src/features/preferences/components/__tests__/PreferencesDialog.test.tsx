import { fireEvent, render, screen } from '@testing-library/react'

import { LayoutModeProvider } from '../../../../contexts/LayoutModeContext'
import { ThemeProvider } from '../../../../contexts/ThemeContext'
import {
  loadPreferences,
  PREFERENCES_STORAGE_KEY,
} from '../../utils/preferences'
import type { RuntimeInfo } from '../../utils/runtimeInfo'
import { PreferencesDialog, type PreferencesTab } from '../PreferencesDialog'

const APP = {
  name: 'slim',
  version: '1.2.3',
  homepage: 'https://github.com/ImagingDataCommons/slim',
}

const CONFIG = { mode: 'dark', servers: [{ id: 'local', url: '/dicomweb' }] }

const RUNTIME: RuntimeInfo = {
  config: CONFIG,
  configName: 'test',
  slimCommit: 'abcdef1234567',
  dmvVersion: '0.48.0',
  browserLabel: 'Test browser',
  userAgent: 'test-agent',
}

function renderDialog(
  initialTab: PreferencesTab = 'general',
  onOpenChange: (open: boolean) => void = vi.fn(),
  compact = false,
  runtime: RuntimeInfo = RUNTIME,
): void {
  render(
    <ThemeProvider>
      <LayoutModeProvider
        value={{
          compactChrome: compact,
          overlayPanels: compact,
          coarsePointer: compact,
        }}
      >
        <PreferencesDialog
          open
          onOpenChange={onOpenChange}
          app={APP}
          initialTab={initialTab}
          runtimeInfo={runtime}
        />
      </LayoutModeProvider>
    </ThemeProvider>,
  )
}

describe('PreferencesDialog', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('exposes the sections as tabs with one selected panel', () => {
    renderDialog('annotations')
    const tab = screen.getByRole('tab', { name: 'Annotations' })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(tab).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'General' })).toHaveAttribute(
      'tabindex',
      '-1',
    )
    expect(screen.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      tab.id,
    )
  })

  it('moves between tabs with the arrow keys', () => {
    renderDialog('general')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'General' }), {
      key: 'ArrowUp',
    })
    const about = screen.getByRole('tab', { name: 'About Slim' })
    expect(about).toHaveAttribute('aria-selected', 'true')
    expect(about).toHaveFocus()
    expect(screen.getByText('Version and build information')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Save preferences' }),
    ).not.toBeInTheDocument()
  })

  it('saves edited preferences and closes', () => {
    const onOpenChange = vi.fn()
    renderDialog('general', onOpenChange)
    fireEvent.click(screen.getByRole('switch', { name: 'Compact rows' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(loadPreferences().compactRows).toBe(true)
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).not.toBeNull()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('saves which viewport overlays are shown', () => {
    renderDialog('general')
    for (const name of [
      'Overview map',
      'Scale and position',
      'Slide name',
      'Zoom controls',
    ]) {
      const toggle = screen.getByRole('switch', { name })
      expect(toggle).toBeChecked()
      fireEvent.click(toggle)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(loadPreferences()).toEqual(
      expect.objectContaining({
        showOverviewMap: false,
        showViewportInfo: false,
        showSlideLabel: false,
        showZoomControls: false,
      }),
    )
  })

  it('lists every keyboard shortcut', () => {
    renderDialog('keys')
    expect(screen.getByText('Draw ROI')).toBeInTheDocument()
    expect(screen.getByText('Go to position')).toBeInTheDocument()
  })

  /** The dialog opened on `tab` for a deployment with `config` */
  const renderForDeployment = (
    tab: PreferencesTab,
    config: Record<string, unknown>,
  ): void => {
    renderDialog(tab, vi.fn(), false, {
      ...RUNTIME,
      config: { ...CONFIG, ...config },
    })
  }

  it("lists only the deployment's toolbar tools, and saves those turned off", () => {
    renderForDeployment('general', { toolbarTools: ['draw', 'save', 'goTo'] })
    expect(
      screen.queryByRole('switch', { name: 'Select ROI' }),
    ).not.toBeInTheDocument()
    const save = screen.getByRole('switch', { name: 'Save ROIs' })
    expect(save).toBeChecked()
    fireEvent.click(save)
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(loadPreferences().hiddenToolbarTools).toEqual(['save'])
  })

  it('says so when the deployment shows no toolbar tools', () => {
    renderForDeployment('general', { toolbarTools: [] })
    expect(
      screen.getByText('This deployment shows no toolbar tools.'),
    ).toBeInTheDocument()
  })

  it('lists the shortcuts of the tools in use only', () => {
    renderForDeployment('general', { toolbarTools: ['draw', 'goTo'] })
    fireEvent.click(screen.getByRole('switch', { name: 'Draw ROI' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Keyboard shortcuts' }))
    expect(screen.queryByText('Draw ROI')).not.toBeInTheDocument()
    expect(screen.queryByText('Select ROI')).not.toBeInTheDocument()
    expect(screen.getByText('Go to position')).toBeInTheDocument()
  })

  it('leaves out drawing and removal settings the deployment does not allow', () => {
    renderForDeployment('annotations', { toolbarTools: ['goTo'] })
    expect(screen.queryByText('Drawing style')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('switch', { name: 'Confirm before removing' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('Measurements')).toBeInTheDocument()
  })

  it('leaves out worklist settings where the deployment has no worklist', () => {
    renderForDeployment('general', { disableWorklist: true })
    expect(
      screen.queryByRole('switch', { name: 'Compact rows' }),
    ).not.toBeInTheDocument()
  })

  it('resets the open tab only, and only once Save is pressed', () => {
    renderDialog('general')
    const reset = screen.getByRole('button', { name: 'Reset General' })
    expect(reset).toBeDisabled()
    fireEvent.click(screen.getByRole('switch', { name: 'Slide name' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Annotations' }))
    expect(
      screen.getByRole('button', { name: 'Reset Annotations' }),
    ).toBeDisabled()
    fireEvent.click(screen.getByRole('tab', { name: 'General' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reset General' }))
    expect(screen.getByRole('switch', { name: 'Slide name' })).toBeChecked()
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull()
  })

  it('has no reset on tabs without settings', () => {
    renderDialog('keys')
    expect(
      screen.queryByRole('button', { name: /^Reset/ }),
    ).not.toBeInTheDocument()
  })

  it('stacks the Application section in the compact tablist', () => {
    renderDialog('config', vi.fn(), true)
    expect(screen.getByRole('tablist')).toHaveAttribute(
      'aria-orientation',
      'horizontal',
    )
    expect(screen.getByText('Application')).toBeInTheDocument()
    expect(
      screen.getByRole('tab', { name: 'Configuration' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'About Slim' })).toBeInTheDocument()
    expect(screen.getByText('public/config/test.js')).toBeInTheDocument()
  })

  it('shows the injected configuration', () => {
    renderDialog('config')
    expect(screen.getByText('public/config/test.js')).toBeInTheDocument()
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Search configuration' }),
      { target: { value: 'dicomweb' } },
    )
    expect(screen.getByText(/1 match/)).toBeInTheDocument()
  })
})
