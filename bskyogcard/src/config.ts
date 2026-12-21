import {envInt, envStr} from '@atproto/common'

export type Config = {
  service: ServiceConfig
}

export type ServiceConfig = {
  port: number
  metricsPort: number
  version?: string
  appviewUrl: string
  chatUrl: string
  chatInternalServiceSecret?: string
  originVerify?: string
}

export type Environment = {
  port?: number
  metricsPort?: number
  version?: string
  appviewUrl?: string
  chatUrl?: string
  chatInternalServiceSecret?: string
  originVerify?: string
}

export const readEnv = (): Environment => {
  return {
    port: envInt('CARD_PORT'),
    metricsPort: envInt('CARD_METRICS_PORT'),
    version: envStr('CARD_VERSION'),
    appviewUrl: envStr('CARD_APPVIEW_URL'),
    chatUrl: envStr('CARD_CHAT_URL'),
    chatInternalServiceSecret: envStr('CHAT_INTERNAL_SERVICE_SECRET'),
    originVerify: envStr('CARD_ORIGIN_VERIFY'),
  }
}

export const envToCfg = (env: Environment): Config => {
  const serviceCfg: ServiceConfig = {
    port: env.port ?? 3000,
    metricsPort: env.metricsPort ?? 3001,
    version: env.version,
    appviewUrl: env.appviewUrl ?? 'https://api.bsky.app',
    chatUrl: env.chatUrl ?? 'https://api.bsky.chat',
    chatInternalServiceSecret: env.chatInternalServiceSecret,
    originVerify: env.originVerify,
  }
  return {
    service: serviceCfg,
  }
}
