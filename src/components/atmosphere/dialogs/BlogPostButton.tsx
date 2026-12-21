import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a} from '#/alf'
import {ButtonIcon, ButtonText} from '#/components/Button'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalLinkIcon} from '#/components/icons/Square'
import {Link} from '#/components/Link'
import {useAnalytics} from '#/analytics'

/**
 * Links to the Atmosphere blog post from `atmosphere_screen:blog_post:config`,
 * so the link can change without a release. Renders nothing unless the config
 * has an https URL.
 */
export function BlogPostButton({testID}: {testID?: string}) {
  const {t: l} = useLingui()
  const url = useBlogPostUrl()
  if (!url) return null

  return (
    <Link
      to={url}
      label={l`Read the blog post`}
      color="secondary"
      size="large"
      // Links start-align their content; this one is a button.
      style={[a.justify_center]}
      testID={testID}>
      <ButtonText>
        <Trans>Read the blog post</Trans>
      </ButtonText>
      <ButtonIcon icon={ExternalLinkIcon} />
    </Link>
  )
}

function useBlogPostUrl() {
  const ax = useAnalytics()
  const {url} = ax.features.getValue<{url?: unknown}>(
    ax.features.AtmosphereScreenBlogPostConfig,
    {},
  )
  return typeof url === 'string' && /^https:\/\/\S+$/.test(url)
    ? url
    : undefined
}
