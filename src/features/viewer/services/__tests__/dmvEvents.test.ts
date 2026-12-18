import { subscribeDmvEvents } from '../dmvEvents'

function publish(target: EventTarget, type: string, payload: unknown): void {
  target.dispatchEvent(
    new CustomEvent(type, { detail: { payload, time: new Date() } }),
  )
}

describe('subscribeDmvEvents', () => {
  it('ignores events that are not CustomEvents', () => {
    const target = new EventTarget()
    const onStarted = vi.fn()
    subscribeDmvEvents(target, {
      dicommicroscopyviewer_loading_started: onStarted,
    })
    target.dispatchEvent(new Event('dicommicroscopyviewer_loading_started'))
    expect(onStarted).not.toHaveBeenCalled()
  })

  it('passes undefined when the event has no detail', () => {
    const target = new EventTarget()
    const onEnded = vi.fn()
    subscribeDmvEvents(target, { dicommicroscopyviewer_loading_ended: onEnded })
    target.dispatchEvent(new CustomEvent('dicommicroscopyviewer_loading_ended'))
    expect(onEnded).toHaveBeenCalledWith(undefined)
  })

  it('removes every listener once, including error events', () => {
    const target = new EventTarget()
    const removeSpy = vi.spyOn(target, 'removeEventListener')
    const onError = vi.fn()
    const onFrameError = vi.fn()
    const unsubscribe = subscribeDmvEvents(target, {
      dicommicroscopyviewer_loading_error: onError,
      dicommicroscopyviewer_frame_loading_error: onFrameError,
    })
    unsubscribe()
    unsubscribe()
    publish(target, 'dicommicroscopyviewer_loading_error', null)
    publish(target, 'dicommicroscopyviewer_frame_loading_error', {})
    expect(onError).not.toHaveBeenCalled()
    expect(onFrameError).not.toHaveBeenCalled()
    expect(removeSpy).toHaveBeenCalledTimes(2)
  })

  it('skips undefined handlers', () => {
    const target = new EventTarget()
    const addSpy = vi.spyOn(target, 'addEventListener')
    subscribeDmvEvents(target, { dicommicroscopyviewer_roi_drawn: undefined })
    expect(addSpy).not.toHaveBeenCalled()
  })
})
