/** Ключи контейнера inversify. */
export const TOKENS = {
  window: Symbol('window'),
  fetch: Symbol('fetch'),
  httpClient: Symbol('httpClient'),
  showroomsApi: Symbol('showroomsApi'),
  catalogStore: Symbol('catalogStore'),
  maskStore: Symbol('maskStore'),
  stageElement: Symbol('stageElement'),
  stageHost: Symbol('stageHost'),
  stageScene: Symbol('stageScene'),
  ticker: Symbol('ticker'),
  glbLoader: Symbol('glbLoader'),
  maskView: Symbol('maskView'),
  maskController: Symbol('maskController'),
} as const
