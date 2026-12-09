/** Whether a keyboard event belongs to an IME composition. */
export function isIMEComposing(event: object): boolean {
  /*
   * Safari can fire the confirming keydown after compositionend, when
   * isComposing is already false but keyCode is still 229.
   */
  return (
    ('isComposing' in event && event.isComposing === true) ||
    ('keyCode' in event && event.keyCode === 229)
  )
}
