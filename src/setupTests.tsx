// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import { TextDecoder, TextEncoder } from 'node:util'
import '@testing-library/jest-dom'

// jsdom does not provide these, and react-router 7 uses them when it loads.
Object.assign(global, { TextDecoder, TextEncoder })

global.matchMedia =
  global.matchMedia !== undefined
    ? global.matchMedia
    : (query: string): MediaQueryList => ({
        media: query,
        matches: false,
        onchange: null,
        addListener() {
          // Mock implementation - intentionally empty
        },
        removeListener() {
          // Mock implementation - intentionally empty
        },
        addEventListener() {
          // Mock implementation - intentionally empty
        },
        removeEventListener() {
          // Mock implementation - intentionally empty
        },
        dispatchEvent() {
          return false
        },
      })
