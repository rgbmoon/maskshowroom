import { Injectable } from '@nestjs/common'
import { hash, verify } from 'argon2'

import { PASSWORD_HASH_OPTIONS } from './constants'

/** Хэши паролей argon2id. */
@Injectable()
export class PasswordHasher {
  hash(password: string): Promise<string> {
    return hash(password, PASSWORD_HASH_OPTIONS)
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return verify(passwordHash, password)
  }
}
