import {useLingui} from '@lingui/react/macro'

import {ThemeProvider} from '#/alf'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareIcon} from '#/components/icons/ArrowShareRight'
import {DotGrid3x1_Stroke2_Corner0_Rounded as DotsIcon} from '#/components/icons/DotGrid'
import {Download_Stroke2_Corner0_Rounded as DownloadIcon} from '#/components/icons/Download'
import * as InlineMenu from '#/components/InlineMenu'
import {CircleChromeButton} from './CircleChromeButton'

type Props = {
  onPressShare: () => void
  onPressSave: () => void
}

export function ImageMenu({onPressShare, onPressSave}: Props) {
  const {t: l} = useLingui()

  return (
    // The lightbox is always dark, so its menu is too.
    <ThemeProvider theme="dark">
      <InlineMenu.Root>
        <InlineMenu.Trigger label={l`Image options`}>
          {({props}) => (
            <CircleChromeButton
              icon={DotsIcon}
              iconStyle={{transform: [{rotate: '90deg'}]}}
              label={props.accessibilityLabel}
              onPress={props.onPress}
            />
          )}
        </InlineMenu.Trigger>
        <InlineMenu.Outer>
          <InlineMenu.Item label={l`Share image`} onPress={onPressShare}>
            <InlineMenu.ItemText>{l`Share image`}</InlineMenu.ItemText>
            <InlineMenu.ItemIcon icon={ShareIcon} />
          </InlineMenu.Item>
          <InlineMenu.Item label={l`Save image`} onPress={onPressSave}>
            <InlineMenu.ItemText>{l`Save image`}</InlineMenu.ItemText>
            <InlineMenu.ItemIcon icon={DownloadIcon} />
          </InlineMenu.Item>
        </InlineMenu.Outer>
      </InlineMenu.Root>
    </ThemeProvider>
  )
}
