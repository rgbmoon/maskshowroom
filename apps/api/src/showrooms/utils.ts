import { DomainError } from '#src/domain-error'

/** Адрес сайта без пути. По открытому HTTP пароль не отправляем: он годится только внутри Docker и на этом компьютере. */
export const parseSiteOrigin = (address: string): string => {
  const url = URL.canParse(address) ? new URL(address) : undefined
  const isLocal = url?.protocol === 'http:' && !url.hostname.includes('.')

  if (!url || !(url.protocol === 'https:' || isLocal)) {
    throw new DomainError('validation_failed', 'The address must start with https://')
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new DomainError('validation_failed', 'Give only the address of the site, like https://example.com')
  }

  return url.origin
}
