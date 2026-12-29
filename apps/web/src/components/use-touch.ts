import { useEffect, useState } from 'react'

/** Чем посетитель пользуется: `true` — пальцем. Сначала судим по устройству, потом — по последнему нажатию. */
export const useTouch = (isTouchDevice: boolean): boolean => {
  const [isTouch, setTouch] = useState(isTouchDevice)

  useEffect(() => {
    const onDown = ({ pointerType }: PointerEvent) => setTouch(pointerType !== 'mouse')
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [])

  return isTouch
}
