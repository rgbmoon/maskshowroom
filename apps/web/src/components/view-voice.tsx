import { observer } from 'mobx-react-lite'
import { useEffect, useEffectEvent, useState } from 'react'

import type { ViewStore } from '#src/stores/view'

import { VOICE_DELAY } from './constants'
import { Spoken } from './spoken.tsx'
import { describeView } from './utils'

/** Поворот и масштаб для программы чтения с экрана: одной фразой, когда вид остановился. */
export const ViewVoice = observer(function ViewVoice({ view }: { view: ViewStore }) {
  const { turn, tilt, zoom } = view
  const [spoken, setSpoken] = useState(() => ({ parts: describeView(view), text: '' }))

  const speak = useEffectEvent(() => {
    const parts = describeView(view)
    const changed = parts.filter((part, index) => part !== spoken.parts[index])
    if (changed.length > 0) setSpoken({ parts, text: `${changed.join(', ')}.` })
  })
  // Каждое движение начинает отсчёт заново
  useEffect(() => {
    const timer = setTimeout(speak, VOICE_DELAY)
    return () => clearTimeout(timer)
  }, [turn, tilt, zoom])

  return <Spoken>{spoken.text}</Spoken>
})
