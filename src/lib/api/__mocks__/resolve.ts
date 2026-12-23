import {jest} from '@jest/globals'

/*
 * The real module pulls in native-only dependencies (reanimated via the GIF
 * helpers), so tests that import the composer store use this stub through
 * `jest.mock('#/lib/api/resolve')`.
 */

export class EmbeddingDisabledError extends Error {
  constructor() {
    super('Embedding is disabled for this record')
  }
}

export class PostNotFoundError extends Error {
  constructor() {
    super('getPost: post not found')
  }
}

export const resolveLink = jest.fn()
export const resolveGif = jest.fn()
