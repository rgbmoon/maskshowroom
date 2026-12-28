import type { PipeTransform } from '@nestjs/common'
import type { ZodType } from 'zod'

import { DomainError } from './domain-error'

/** Разбирает тело, параметры пути или запроса схемой из контрактов: `@Body(new ZodPipe(schema))`. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  private readonly schema: ZodType<T>

  constructor(schema: ZodType<T>) {
    this.schema = schema
  }

  transform(value: unknown): T {
    const result = this.schema.safeParse(value)

    if (result.success) return result.data

    throw new DomainError(
      'validation_failed',
      'Check the fields',
      result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }))
    )
  }
}
