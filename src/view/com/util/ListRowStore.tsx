import {createContext, useContext} from 'react'

/**
 * Per-row storage that belongs to the list rather than the row's components,
 * so it survives the row being unmounted by web virtualization and lives as
 * long as the row would have stayed mounted without it.
 */
export type ListRowStore = Map<string, unknown>

const Context = createContext<ListRowStore | null>(null)
Context.displayName = 'ListRowStoreContext'

export const ListRowStoreProvider = Context.Provider

/** Null outside a web `List` row. */
export function useListRowStore() {
  return useContext(Context)
}
