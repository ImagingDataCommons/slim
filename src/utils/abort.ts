/**
 * Whether an error is the rejection of a request cancelled through an
 * `AbortSignal` (a `DOMException` or any error named `AbortError`).
 */
export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}
