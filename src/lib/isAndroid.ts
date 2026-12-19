/** True in the Android app (its web view says so), false on every desktop. */
export function isAndroid(): boolean {
  return /\bAndroid\b/.test(navigator.userAgent);
}
