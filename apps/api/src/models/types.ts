import type { ModelLink } from '@maskshowroom/contracts/models'

/** Выдаёт временные ссылки на файлы моделей. Реализация — под токеном `MODEL_LINKS`. */
export interface ModelLinks {
  create: (model: { sha256: string; sizeBytes: number }) => ModelLink
}
