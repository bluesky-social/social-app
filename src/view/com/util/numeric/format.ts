import {type I18n} from '@lingui/core'

import {cachedFormat} from '#/locale/cachedFormat'

export const formatCount = (i18n: I18n, num: number) => {
  return cachedFormat(i18n, `count:${num}`, () =>
    i18n.number(num, {
      notation: 'compact',
      maximumFractionDigits: 1,
      roundingMode: 'trunc',
    }),
  )
}
