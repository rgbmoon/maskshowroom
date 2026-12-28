export const CATALOG_STATUS = {
  idle: 'idle',
  loading: 'loading',
  ready: 'ready',
  error: 'error',
} as const

export const MASK_STATUS = {
  idle: 'idle',
  loading: 'loading',
  ready: 'ready',
  error: 'error',
} as const

/** Состояние самого 3D: `unsupported` — в браузере нет WebGL, `failed` — код сцены не загрузился или не запустился. */
export const STAGE_STATUS = {
  loading: 'loading',
  ready: 'ready',
  unsupported: 'unsupported',
  failed: 'failed',
} as const
