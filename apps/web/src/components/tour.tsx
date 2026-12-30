import { observer } from 'mobx-react-lite'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, RefObject } from 'react'

import type { MaskStore } from '#src/stores/mask'
import type { TourStore } from '#src/stores/tour'
import { DEMO_SHARE, TOUR_DEMO, TOUR_PHASE, TOUR_STEP } from '#src/stores/tour-constants'
import type { TourStep } from '#src/stores/tour-constants'
import type { ViewStore } from '#src/stores/view'

import { TOUR_BEAT, TOUR_PAUSE } from './constants'
import { stepText } from './tour-text'
import styles from './tour.module.css'

type TourProps = {
  tour: TourStore
  view: ViewStore
  mask: MaskStore
  isTouch: boolean
  /** Движение отключено: вместо показа — список шагов. */
  isReduced: boolean
  /** Поверх сцены открыто окно: показывать некому. */
  isHidden: boolean
  /** Сюда уходит фокус, когда плашка исчезает вместе с кнопкой. */
  sceneRef: RefObject<HTMLElement | null>
}

/**
 * Тур: небольшая плашка и пальцы-точки над рабочей сценой. Шаги считает стор. Время идёт по событиям CSS-анимаций: на
 * скрытой вкладке они стоят, и тур стоит вместе с ними.
 */
export const Tour = observer(function Tour({ tour, view, mask, isTouch, isReduced, isHidden, sceneRef }: TourProps) {
  const { phase, step, isShowing } = tour
  if (phase === TOUR_PHASE.off) return null
  if (phase === TOUR_PHASE.farewell) {
    return <Timer key={phase} time={TOUR_PAUSE.farewell} onEnd={() => tour.close()} />
  }

  const isDemo = !isReduced && phase === TOUR_PHASE.step
  return (
    <>
      <Watch tour={tour} view={view} mask={mask} />
      {/* Соседнюю маску показывает не фигура, а круг на сцене: пальцы ему не нужны */}
      {isDemo && !isHidden && isShowing && step !== TOUR_STEP.swap && (
        <Demo key={step} tour={tour} step={step} isTouch={isTouch} />
      )}
      {isDemo && !isShowing && <Timer key={tour.wait} time={TOUR_PAUSE.resume} onEnd={() => tour.resume()} />}
      {!isReduced && phase === TOUR_PHASE.praise && (
        <Timer key={step} time={TOUR_PAUSE.praise} onEnd={() => tour.advance()} />
      )}
      {/* Маска не загрузилась: на этом месте стоит плашка ошибки */}
      {mask.failedId === null && <Plaque tour={tour} isTouch={isTouch} isList={isReduced} sceneRef={sceneRef} />}
    </>
  )
})

/** Следит за видом, маской и руками посетителя. Отдельно от плашки: показ меняет вид много раз в секунду. */
const Watch = observer(function Watch({ tour, view, mask }: Pick<TourProps, 'tour' | 'view' | 'mask'>) {
  const { turn, zoom } = view
  const { shownId } = mask
  useEffect(() => tour.notice(), [tour, turn, zoom, shownId])

  useEffect(() => {
    const listening = new AbortController()
    const { signal } = listening
    const onLift = ({ pointerId }: PointerEvent) => tour.release(pointerId)
    // Нажатие узнаём раньше сцены: показ должен уступить до того, как она возьмёт поворот. Отпускание — после неё:
    // сначала щипок доводит масштаб сам
    window.addEventListener('pointerdown', ({ pointerId }) => tour.hold(pointerId), { signal, capture: true })
    window.addEventListener('pointerup', onLift, { signal })
    window.addEventListener('pointercancel', onLift, { signal })
    window.addEventListener('wheel', () => tour.yield(), { signal, capture: true, passive: true })
    return () => listening.abort()
  }, [tour])

  return null
})

type PlaqueProps = Pick<TourProps, 'tour' | 'isTouch' | 'sceneRef'> & { isList: boolean }

const Plaque = observer(function Plaque({ tour, isTouch, isList, sceneRef }: PlaqueProps) {
  const plaque = useRef<HTMLElement>(null)
  const { steps, step, phase, done } = tour

  useLayoutEffect(() => {
    const element = plaque.current
    const scene = sceneRef.current
    return () => {
      if (element?.contains(document.activeElement)) scene?.focus()
    }
  }, [sceneRef])

  if (isList) {
    return (
      <section ref={plaque} data-tinted aria-label="Quick tour" className={styles.plaque}>
        <ol>
          {steps.map((item) => {
            const { title, hint } = stepText(item, isTouch)
            return (
              <li key={item} data-done={done.has(item) || undefined}>
                <strong>{title}</strong> {hint}
                {done.has(item) && <span className={styles.done}> Done.</span>}
              </li>
            )
          })}
        </ol>
        <button type="button" onClick={() => tour.skip()}>
          Got it
        </button>
      </section>
    )
  }

  const { title, hint } = stepText(step, isTouch)
  return (
    <section
      ref={plaque}
      data-tinted
      aria-label="Quick tour"
      className={styles.plaque}
      data-praise={phase === TOUR_PHASE.praise || undefined}
    >
      <p>
        <strong className={styles.title}>{title}</strong>
        {hint}
      </p>
      <div className={styles.row}>
        <span aria-hidden="true" className={styles.pips}>
          {steps.map((item) => (
            <i key={item} data-state={done.has(item) ? 'done' : item === step ? 'now' : undefined} />
          ))}
        </span>
        <button type="button" onClick={() => tour.skip()}>
          Skip tour
        </button>
      </div>
    </section>
  )
})

type DemoProps = { tour: TourStore; step: Exclude<TourStep, 'swap'>; isTouch: boolean }

/** Пальцы или колёсико: движутся по CSS, а фигуру в такт им ведёт стор. */
const Demo = ({ tour, step, isTouch }: DemoProps) => {
  const isWheel = !isTouch && step !== TOUR_STEP.turn
  const hands = isWheel ? [1] : step === TOUR_STEP.turn ? [1] : [-1, 1]
  const time = { '--cycle': `${TOUR_DEMO[step].duration / DEMO_SHARE}ms`, '--beat': `${TOUR_BEAT}ms` } as CSSProperties

  return (
    <div aria-hidden="true" className={styles.demo} style={time}>
      <i className={styles.beat} onAnimationIteration={({ elapsedTime }) => tour.play(elapsedTime * 1000)} />
      <div className={styles.hands}>
        {hands.map((side) => (
          <i
            key={side}
            className={isWheel ? styles.wheel : styles.finger}
            data-step={step}
            style={{ '--side': side } as CSSProperties}
          />
        ))}
      </div>
    </div>
  )
}

const Timer = ({ time, onEnd }: { time: number; onEnd: () => void }) => (
  <i aria-hidden="true" className={styles.timer} style={{ animationDuration: `${time}ms` }} onAnimationEnd={onEnd} />
)
