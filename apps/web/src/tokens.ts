/** Ключи контейнера inversify. */
export const TOKENS = {
  fetch: Symbol('fetch'),
  httpClient: Symbol('httpClient'),
  showroomsApi: Symbol('showroomsApi'),
  catalogStore: Symbol('catalogStore'),
} as const
