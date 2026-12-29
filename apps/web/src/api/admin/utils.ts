import { DEFAULT_MASK_FIT, MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'
import { maskFitSchema } from '@maskshowroom/contracts/models'
import type { MaskFit } from '@maskshowroom/contracts/models'
import { createShowroomRequestSchema } from '@maskshowroom/contracts/showrooms'

import type { FileProblem, TitleProblem } from './types'

/** Что не так с названием по правилам контракта; `null` — всё в порядке. */
export const findTitleProblem = (title: string): TitleProblem | null => {
  const { success, error } = createShowroomRequestSchema.shape.title.safeParse(title)
  if (success) return null

  const { code } = error.issues[0]
  if (code === 'too_small') return 'empty'
  return code === 'too_big' ? 'too_long' : 'unprintable'
}

/** Причина не отправлять файл; `null` — можно. Содержимое проверяет сервер. */
export const findFileProblem = ({ name, size }: Pick<File, 'name' | 'size'>): FileProblem | null => {
  if (!/\.glb$/i.test(name)) return 'not_glb'
  if (size === 0) return 'empty'
  return size > MODEL_MAX_BYTES ? 'too_large' : null
}

/** Укладывается ли посадка в пределы контракта. */
export const isFitAllowed = (fit: MaskFit): boolean => maskFitSchema.safeParse(fit).success

/** Новая посадка без поправок. */
export const createDefaultFit = (): MaskFit => structuredClone(DEFAULT_MASK_FIT)
