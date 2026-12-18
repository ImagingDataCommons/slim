import { createExternalStore } from '../externalStore'

describe('createExternalStore', () => {
  it('notifies listeners only on change', () => {
    const store = createExternalStore({ x: 1 })
    const listener = vi.fn()
    store.subscribe(listener)
    store.set(store.getSnapshot())
    expect(listener).not.toHaveBeenCalled()
    store.set({ x: 1 })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('stops notifying after unsubscribe', () => {
    const store = createExternalStore('a')
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    unsubscribe()
    store.set('b')
    expect(listener).not.toHaveBeenCalled()
  })
})
