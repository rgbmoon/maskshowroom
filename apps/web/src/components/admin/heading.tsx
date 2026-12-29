import { useEffect, useRef } from 'react'

type HeadingProps = { children: string }

/** Заголовок страницы панели. Берёт фокус при её открытии: так переход слышно и клавиатура продолжает с начала. */
export const Heading = ({ children }: HeadingProps) => {
  const ref = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    document.title = `${children} · Mask showroom`
  }, [children])

  return (
    <h1 ref={ref} tabIndex={-1} className="text-2xl font-semibold outline-none">
      {children}
    </h1>
  )
}
