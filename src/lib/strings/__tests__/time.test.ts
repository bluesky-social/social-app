import {getCalendars} from 'expo-localization'
import {setupI18n} from '@lingui/core'

import {formatDateTime} from '../time'

const mockAppReturnListeners = new Set<() => void>()
jest.mock('#/lib/appState', () => ({
  onAnyAppReturn: (cb: () => void) => {
    mockAppReturnListeners.add(cb)
    return {remove: () => mockAppReturnListeners.delete(cb)}
  },
}))

function returnToApp() {
  for (const listener of mockAppReturnListeners) listener()
}

const i18n = setupI18n()
i18n.loadAndActivate({locale: 'en-US', messages: {}})
const date = new Date('2026-05-29T14:54:00Z')
const options: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
}

describe('formatDateTime', () => {
  const getCalendarsMock = jest.mocked(getCalendars)

  function mockUses24hourClock(uses24hourClock: boolean | null) {
    getCalendarsMock.mockReturnValue([
      {uses24hourClock} as ReturnType<typeof getCalendars>[number],
    ])
  }

  beforeEach(() => {
    returnToApp()
    getCalendarsMock.mockClear()
  })

  it('uses 24-hour time when the device does', () => {
    mockUses24hourClock(true)

    expect(formatDateTime(i18n, date, options)).toBe('14:54')
  })

  it('uses 12-hour time when the device does', () => {
    mockUses24hourClock(false)

    const formatted = formatDateTime(i18n, date, options)
    expect(formatted).toContain('2:54')
    expect(formatted).toContain('PM')
  })

  it('falls back to the locale when the device preference is unavailable', () => {
    mockUses24hourClock(null)

    expect(formatDateTime(i18n, date, options)).toContain('PM')
  })

  it('reads the device preference once until the app returns', () => {
    mockUses24hourClock(false)
    formatDateTime(i18n, date, options)
    mockUses24hourClock(true)

    expect(formatDateTime(i18n, date, options)).toContain('PM')
    expect(getCalendarsMock).toHaveBeenCalledTimes(1)

    returnToApp()

    expect(formatDateTime(i18n, date, options)).toBe('14:54')
    expect(getCalendarsMock).toHaveBeenCalledTimes(2)
  })
})
