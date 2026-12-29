const BUTTON =
  'inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md px-4 text-sm font-medium ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-60'

export const BUTTON_STYLE = {
  primary: `${BUTTON} bg-blue-700 text-white hover:bg-blue-800 focus-visible:outline-blue-700`,
  secondary: `${BUTTON} border border-gray-400 bg-white text-gray-900 hover:bg-gray-100 focus-visible:outline-blue-700`,
  danger: `${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-700`,
} as const

// Мельче 16 пикселей iOS приближает страницу при вводе
export const INPUT_STYLE =
  'min-h-10 w-full rounded-md border border-gray-400 bg-white px-3 text-base text-gray-900 ' +
  'focus:outline-2 focus:outline-blue-700 aria-invalid:border-red-700'

export const LINK_STYLE = 'rounded-sm text-blue-700 underline focus-visible:outline-2 focus-visible:outline-blue-700'

export const ERROR_STYLE = 'text-sm text-red-700'
