import { ADMIN_PATH, LOGIN_PATH } from './constants'

/** Куда вести после входа. Адрес приходит из строки браузера, поэтому годится только страница внутри панели. */
export const resolveNextPath = (next: string | null, origin: string): string => {
  if (next === null || !URL.canParse(next, origin)) return ADMIN_PATH

  // `URL` убирает `..` и обратные черты: проверяем то, что увидел бы браузер
  const url = new URL(next, origin)
  const isInside = url.origin === origin && url.pathname.startsWith(`${ADMIN_PATH}/`)
  return isInside && url.pathname !== LOGIN_PATH ? url.pathname + url.search : ADMIN_PATH
}

export const loginPathFor = (next: string): string =>
  next === ADMIN_PATH ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(next)}`
