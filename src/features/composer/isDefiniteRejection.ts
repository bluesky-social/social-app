/**
 * Whether a failed write's HTTP status proves nothing was written: a 4xx
 * response. The exceptions are timeouts: a proxy can return 408 (Request
 * Timeout) or 499 (client closed request) after forwarding the request, so
 * those stay ambiguous, like transport errors and 5xx responses.
 */
export function isDefiniteRejection(
  status: number | undefined,
): status is number {
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 499
  )
}
