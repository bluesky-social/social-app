import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  getAssociatedProfile,
  getGalleryImages,
} from '#/components/atmosphere/content'
import {useOpenGalleryViewer} from '#/components/atmosphere/GalleryViewer/scope'
import {
  LIST_ITEM_IMAGE_SIZE,
  ListItemDetails,
  ListItemLayout,
  useListItemDetailsStyle,
} from '#/components/atmosphere/ListItem'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText, Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {type app, social} from '#/lexicons'

/**
 * A gallery in a list: two of its photos fanned out, its caption, author,
 * photo count and app, and the options menu, with sharing.
 */
export function PhotoCardListItem({
  view,
  onPressCallback,
}: {
  view: app.bsky.embed.external.ViewGallery
  /** Called when the gallery's links are pressed. */
  onPressCallback?: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const style = useListItemDetailsStyle()
  const onAuthorPress = useCardAuthorPress()
  const openViewer = useOpenGalleryViewer(view.uri)
  const images = getGalleryImages(view)
  const author = getAssociatedProfile(view.associatedProfiles)
  const handle = author && sanitizeHandle(author.handle, '@')
  const provider = getAtmosphereProvider(view.providerId)
  const caption = view.title || view.description.trim()
  const photoCount = Math.max(images.length, view.photoCount ?? 0)
  const linkProps = {
    to: view.uri,
    preferNativeApp: true,
    disableMismatchWarning: true,
    label: view.title
      ? l({
          message: `Open gallery: ${view.title}`,
          comment:
            'Accessibility label for a link to a photo gallery. {title} is its name, written by its author.',
        })
      : l`Open photo gallery`,
    accessibilityHint: '',
    onPress: () => {
      onPressCallback?.()
      if (openViewer) {
        openViewer()
        // Stops the link from opening the gallery's app too.
        return false
      }
    },
  }

  if (!images.length) return null

  return (
    <ListItemLayout
      testID="photoCardListItem"
      thumbnail={
        <Link {...linkProps} testID="photoCardListItemImage">
          <FannedPhotos images={images.slice(0, 2)} />
        </Link>
      }
      title={
        <InlineLinkText
          {...linkProps}
          testID="photoCardListItemTitle"
          emoji
          numberOfLines={1}
          style={[a.text_md, a.leading_snug, t.atoms.text]}>
          {caption || l`Photo gallery`}
        </InlineLinkText>
      }
      details={
        <ListItemDetails
          partsText={[
            author && handle && (
              <InlineLinkText
                key="author"
                testID="photoCardListItemAuthor"
                to={makeProfileLink(author)}
                onPress={() => onAuthorPress(author.did)}
                label={l`View profile of ${handle}`}
                style={style}>
                {handle}
              </InlineLinkText>
            ),
            l({
              message: plural(photoCount, {one: '# photo', other: '# photos'}),
              comment: 'Number of photos in a gallery.',
            }),
            provider && (
              <Trans
                key="app"
                comment='The app a photo gallery is on, e.g. "on Grain". The app name includes its icon.'>
                on{' '}
                <AppName app={provider} size="xs">
                  {provider.name}
                </AppName>
              </Trans>
            ),
          ]}
        />
      }
      action={
        <AtmosphereCardMenu
          inline
          includeSharing
          type="photo"
          item={view}
          reportableTypes={[social.grain.gallery.$type]}
          author={author}
        />
      }
    />
  )
}

/**
 * The first photo in front, with the second tilted out behind it, poking past
 * the thumbnail's edges.
 */
function FannedPhotos({images}: {images: ReturnType<typeof getGalleryImages>}) {
  const t = useTheme()
  const [front, back] = images

  return (
    <View
      accessible={false}
      style={{width: LIST_ITEM_IMAGE_SIZE, height: LIST_ITEM_IMAGE_SIZE}}>
      {back && (
        <Photo
          uri={back.thumbnail}
          style={{transform: [{translateX: -3}, {rotate: '-8deg'}]}}
        />
      )}
      <Photo
        uri={front.thumbnail}
        style={
          back && {borderWidth: 1.5, borderColor: t.atoms.bg.backgroundColor}
        }
      />
    </View>
  )
}

function Photo({uri, style}: {uri: string; style: StyleProp<ViewStyle>}) {
  return (
    <View
      style={[a.absolute, a.inset_0, a.overflow_hidden, a.rounded_sm, style]}>
      <Image
        source={{uri}}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        loading="lazy"
        style={[a.absolute, a.inset_0]}
      />
      <MediaInsetBorder style={a.rounded_sm} />
    </View>
  )
}
