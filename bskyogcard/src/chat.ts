import {ChatBskyGroupDefs} from '@atproto/api'
import {SignJWT} from 'jose'

import {type ServiceConfig} from './config.js'

const method = 'internal.bsky.group.getJoinLinkPreviews'

export async function getChatJoinLinkPreview(
  {chatUrl, chatInternalServiceSecret}: ServiceConfig,
  code: string,
): Promise<ChatBskyGroupDefs.JoinLinkPreviewView | undefined> {
  if (!chatInternalServiceSecret) return

  const token = await new SignJWT({lxm: method})
    .setProtectedHeader({alg: 'HS256', typ: 'internal+jwt'})
    .setIssuer('ogcard')
    .setAudience('chat')
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(Buffer.from(chatInternalServiceSecret, 'utf8'))

  const response = await fetch(new URL(`/xrpc/${method}`, chatUrl), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({codes: [code]}),
    redirect: 'error',
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`Chat join-link preview returned HTTP ${response.status}`)
  }
  const {joinLinkPreviews} = (await response.json()) as {
    joinLinkPreviews: unknown[]
  }
  const preview = joinLinkPreviews[0]
  if (!ChatBskyGroupDefs.isJoinLinkPreviewView(preview)) return
  const result = ChatBskyGroupDefs.validateJoinLinkPreviewView(preview)
  if (result.success) return result.value
}
