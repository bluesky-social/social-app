import {type $Typed} from '@atproto/lex'

import type * as Dialog from '#/components/Dialog'
import {type app, type chat, type com} from '#/lexicons'

export type ReportSubjectConvoMessage = {
  view: 'convo' | 'message'
  convoId: string
  message: chat.bsky.convo.defs.MessageView
}

export type ReportSubjectConvo = {
  convoId: string
  did: string
}

export type ReportSubject =
  | $Typed<app.bsky.actor.defs.ProfileViewBasic>
  | $Typed<app.bsky.actor.defs.ProfileView>
  | $Typed<app.bsky.actor.defs.ProfileViewDetailed>
  | $Typed<app.bsky.actor.defs.StatusView>
  | $Typed<app.bsky.graph.defs.ListView>
  | $Typed<app.bsky.feed.defs.GeneratorView>
  | $Typed<app.bsky.graph.defs.StarterPackView>
  | $Typed<app.bsky.feed.defs.PostView>
  | $Typed<app.bsky.actor.defs.ProfileLinkView>
  | $Typed<app.bsky.embed.external.ViewArticle>
  | $Typed<app.bsky.embed.external.ViewGallery>
  | $Typed<com.atproto.repo.strongRef.Main>
  | ReportSubjectConvoMessage
  | ReportSubjectConvo

export type ParsedReportSubject =
  | {
      type: 'post'
      uri: string
      cid: string
      nsid: string
      attributes: {
        reply: boolean
        image: boolean
        video: boolean
        link: boolean
        quote: boolean
      }
    }
  | {
      type: 'status'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type: 'list'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type: 'feed'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type: 'starterPack'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type: 'profileLink'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type:
        | 'article'
        | 'photo'
        | 'publication'
        | 'gallery'
        | 'livestream'
        | 'record'
      uri: string
      cid: string
      nsid: string
    }
  | {
      type: 'account'
      did: string
      nsid: string
    }
  | ({
      type: 'convoMessage'
    } & ReportSubjectConvoMessage)
  | ({
      type: 'convo'
    } & ReportSubjectConvo)

export type ReportDialogProps = {
  control: Dialog.DialogOuterProps['control']
  subject: ParsedReportSubject
  /**
   * Show a success toast after closing. Defaults to false; enable when the
   * caller has no follow-up dialog that already confirms success.
   */
  showSuccessToast?: boolean
  /**
   * Called if the report was successfully submitted, with the reason the user
   * picked.
   */
  onAfterSubmit?: (report: {reason: string | undefined}) => void
  /**
   * Called after the dialog finishes closing.
   */
  onClose?: () => void
}
