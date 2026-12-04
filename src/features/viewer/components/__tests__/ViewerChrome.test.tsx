import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'

import type { OverlayStatus } from '../../utils/overlayLoading'
import { ViewerChromeOverlays } from '../ViewerChrome'

/** The overlays need a live map; these tests are about the status pills */
vi.mock('../ViewportOverlays', () => ({ ViewportOverlays: () => null }))

type Props = ComponentProps<typeof ViewerChromeOverlays>

function renderChrome(
  statusLabel: string | undefined,
  overlayStatus: OverlayStatus | undefined,
) {
  const props = {
    viewerKey: 'slide-1',
    statusLabel,
    overlayStatus,
    derivedLegend: { rows: [], onVisibilityChange: vi.fn() },
  } as unknown as Props
  const view = render(<ViewerChromeOverlays {...props} />)
  return {
    rerender: (
      nextStatus: string | undefined,
      nextOverlay: OverlayStatus | undefined,
    ) =>
      view.rerender(
        <ViewerChromeOverlays
          {...props}
          statusLabel={nextStatus}
          overlayStatus={nextOverlay}
        />,
      ),
  }
}

/** The pill at a placement, and whether it shows */
function pill(placement: 'center' | 'bottom') {
  const status = screen
    .getAllByRole('status')
    .find((element) => element.dataset.placement === placement)
  if (status === undefined) throw new Error(`No ${placement} pill`)
  const box = status.firstElementChild as HTMLElement
  return {
    text: status.textContent,
    isVisible: box.getAttribute('aria-hidden') !== 'true',
  }
}

const segments: OverlayStatus = {
  label: 'Loading segments',
  progress: '3 of 9 frames',
}

describe('ViewerChromeOverlays', () => {
  it('shows one pill at a time, the slide status first', () => {
    const { rerender } = renderChrome('Loading slide', segments)
    expect(pill('center').isVisible).toBe(true)
    expect(pill('bottom').isVisible).toBe(false)

    rerender(undefined, segments)
    expect(pill('center').isVisible).toBe(false)
    expect(pill('bottom')).toEqual({
      text: 'Loading segments · 3 of 9 frames',
      isVisible: true,
    })
  })

  it('keeps the last text while a pill fades out', () => {
    const { rerender } = renderChrome('Updating colors', segments)
    rerender(undefined, segments)
    rerender(undefined, undefined)
    expect(pill('center')).toEqual({
      text: 'Updating colors',
      isVisible: false,
    })
    expect(pill('bottom')).toEqual({
      text: 'Loading segments · 3 of 9 frames',
      isVisible: false,
    })
  })
})
