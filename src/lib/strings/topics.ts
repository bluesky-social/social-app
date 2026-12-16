export function topicKey(value: string): string {
  return value.normalize('NFC').toLowerCase()
}
