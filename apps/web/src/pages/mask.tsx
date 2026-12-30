import { observer } from 'mobx-react-lite'
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'

import { Help } from '#src/components/help.tsx'
import { Icon } from '#src/components/icon.tsx'
import { MaskStrip } from '#src/components/mask-strip.tsx'
import { Notice } from '#src/components/notice.tsx'
import { PassageContext } from '#src/components/passage'
import { Spoken } from '#src/components/spoken.tsx'
import { openRadius, Still } from '#src/components/still.tsx'
import type { StillMotion } from '#src/components/still.tsx'
import { farewellText, spokenTour } from '#src/components/tour-text'
import { Tour } from '#src/components/tour.tsx'
import { useInsets } from '#src/components/use-insets'
import { useReducedMotion } from '#src/components/use-media-query'
import { usePageTitle } from '#src/components/use-page-title'
import { usePageZoomGuard } from '#src/components/use-page-zoom-guard'
import { useTouch } from '#src/components/use-touch'
import { useViewKeys } from '#src/components/use-view-keys'
import { isFromList, isLongTitle, isPlainClick, maskPath, paletteStyle } from '#src/components/utils'
import { ViewControls } from '#src/components/view-controls.tsx'
import { ViewVoice } from '#src/components/view-voice.tsx'
import type { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS, MASK_STATUS, STAGE_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'
import type { TourStore } from '#src/stores/tour'
import { TOUR_PHASE, TOUR_STEP } from '#src/stores/tour-constants'
import type { ViewStore } from '#src/stores/view'

import { FADE, MaskWaveTint, TINTED } from './mask-wave.tsx'
import styles from './mask.module.css'

type MaskPageProps = {
  catalog: CatalogStore
  mask: MaskStore
  view: ViewStore
  tour: TourStore
  /** Телефон или планшет: по нему выбираются слова подсказок до первого нажатия. */
  isTouchDevice: boolean
  /** Страница открыта: пора загрузить и запустить сцену. */
  onStageNeeded: () => void
}

/** Одна маска на сцене. Какую показать, говорит адрес; канвас лежит под страницей, здесь только интерфейс поверх него. */
export const MaskPage = observer(function MaskPage({
  catalog,
  mask,
  view,
  tour,
  isTouchDevice,
  onStageNeeded,
}: MaskPageProps) {
  const { id = '' } = useParams()
  const { state } = useLocation() as { state: unknown }
  const navigate = useNavigate()
  const page = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const helpButton = useRef<HTMLButtonElement>(null)
  const [isHelpOpen, setHelpOpen] = useState(false)
  const isTouch = useTouch(isTouchDevice)
  const isReduced = useReducedMotion()

  const { status, items } = catalog
  const { status: maskStatus, shown, shownId, failedId } = mask
  const chosen = catalog.find(id)
  const isKnown = chosen !== undefined
  // Название и цвета следуют за маской на сцене: пока грузится следующая, они прежние. Цвета ждут ещё и конца волны
  const visible = shownId === null ? chosen : catalog.find(shownId)
  const roomColor = mask.pageColor ?? chosen?.roomColor
  const isMissing = status === CATALOG_STATUS.ready && !isKnown
  const isShown = shown !== null
  const hasStrip = items.length > 1
  const hasStage = mask.stage === STAGE_STATUS.loading || mask.stage === STAGE_STATUS.ready
  const hintId = hintOf(tour, items, id)
  // Под открытой справкой подсказку никто не увидит
  const hinted = hintId === null || isHelpOpen ? undefined : catalog.find(hintId)

  const { opening, finishOpening, setDeparture } = useContext(PassageContext)
  const isOpening = opening !== null && !isReduced
  // Стена закрывает сцену, пока там пусто или комната ещё раскрывается, а потом растворяется
  const isCovered = !isShown || isOpening
  const [isDissolved, setDissolved] = useState(false)
  const isClear = !isCovered && (isDissolved || isReduced)
  const [isLeaving, setLeaving] = useState(false)

  usePageTitle(isMissing ? 'Mask not found' : (visible?.title ?? null))
  usePageZoomGuard(page)
  useInsets(page, view, `${hasStrip} ${hasStage} ${isMissing}`)

  useEffect(() => {
    onStageNeeded()
    void catalog.open()
    return () => {
      tour.close()
      mask.clear()
    }
  }, [catalog, mask, tour, onStageNeeded])

  useEffect(() => {
    if (!isKnown) return
    catalog.lastOpenedId ??= id
    void mask.select(id)
  }, [catalog, id, isKnown, mask])

  // Смена не вышла: адрес возвращается к маске на сцене, а с ним и выбор. Стор читаем заново: эффект выше мог уже начать
  // новую загрузку
  useEffect(() => {
    if (mask.status !== MASK_STATUS.error || mask.selectedId !== id || mask.shownId === null) return
    void navigate(maskPath(mask.shownId), { replace: true, state })
  }, [maskStatus, id, mask, navigate, state])

  useEffect(() => heading.current?.focus(), [])

  // Уйти могут и кнопкой браузера: список должен знать, какая комната сжимается в плитку
  useEffect(() => {
    setDeparture(visible ? { mask: visible, radius: null } : null)
    return () => setDeparture(null)
  }, [visible, setDeparture])

  useEffect(() => {
    if (isClear) tour.offer(hasStrip)
  }, [isClear, hasStrip, tour])

  useEffect(() => {
    tour.suggest(hinted ? { title: hinted.title, roomColor: hinted.roomColor } : null)
    return () => tour.suggest(null)
  }, [hinted, tour])

  // Название на стене встаёт под подписью. До первого кадра, а не после: иначе оно прыгало бы вслед за ней
  useLayoutEffect(() => {
    const title = heading.current
    if (!title) return
    const report = () => mask.setCaptionBottom(title.offsetTop + title.offsetHeight)
    report()
    const observer = new ResizeObserver(report)
    observer.observe(title)
    return () => observer.disconnect()
  }, [mask, visible?.title, isMissing])

  // Нажали на саму сцену: клавиши теперь её, даже если одиночные отключены
  useEffect(() => {
    const onClick = ({ target }: MouseEvent) => {
      if (target instanceof Element && target.closest('#stage')) scene.current?.focus({ preventScroll: true })
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const hasLeft = useRef(false)
  /** К списку ведёт запись истории, из которой пришли; при прямом заходе её нет. Второй раз подряд увёл бы с сайта. */
  const goToList = () => {
    if (hasLeft.current) return
    hasLeft.current = true
    void (isFromList(state) ? navigate(-1) : navigate('/'))
  }

  const leave = () => {
    if (visible) setDeparture({ mask: visible, radius: openRadius(page.current) })
    // Сцену сначала закрывает стена: дальше в плитку сжимается она
    if (isCovered || isReduced) goToList()
    else setLeaving(true)
  }

  const onStillMotionEnd = (motion: StillMotion) => {
    if (motion === 'opening') finishOpening()
    if (motion === 'leaving') setDissolved(true)
    if (motion === 'covering') goToList()
  }

  const step = (by: 1 | -1) => {
    const index = items.findIndex((item) => item.id === id)
    if (index === -1 || !hasStrip) return
    void navigate(maskPath(items[(index + by + items.length) % items.length].id), { replace: true, state })
  }

  useViewKeys({
    view,
    tour,
    isShown,
    isHelpOpen,
    onHelp: () => {
      if (hasStage) setHelpOpen(true)
    },
    onStep: step,
    onLeave: leave,
  })

  if (isMissing) {
    return (
      <Notice>
        <h1>Mask not found</h1>
        <p>This mask is not on the wall. It may have been taken down.</p>
        <Link to="/">See all masks</Link>
      </Notice>
    )
  }

  /** Нажатая кнопка исчезнет вместе с плашкой: фокус не должен потеряться. */
  const retry = (load: () => Promise<void>) => {
    void load()
    heading.current?.focus()
  }

  return (
    <div
      ref={page}
      data-stage-page
      data-single={hasStrip ? undefined : true}
      data-opening={isOpening || undefined}
      className={styles.page}
      style={roomColor === undefined ? undefined : paletteStyle(roomColor)}
    >
      {!isClear && (
        <Still
          mask={chosen}
          motion={isOpening ? 'opening' : isCovered ? undefined : 'leaving'}
          place={isOpening ? opening : null}
          onMotionEnd={onStillMotionEnd}
        />
      )}
      {isLeaving && <Still mask={visible} motion="covering" onMotionEnd={onStillMotionEnd} />}
      {hasStrip && <div {...FADE} className={styles.fade} />}

      <h1
        {...TINTED}
        ref={heading}
        tabIndex={-1}
        className={styles.title}
        data-long={(visible && isLongTitle(visible.title)) || undefined}
      >
        {visible?.title}
      </h1>

      {isShown && (
        <>
          <div
            ref={scene}
            data-scene
            tabIndex={0}
            role="group"
            aria-roledescription="3D view"
            aria-label={`Figure wearing ${visible?.title ?? 'a mask'}`}
            aria-describedby="scene-keys"
            className={styles.scene}
          />
          <p id="scene-keys" hidden>
            Arrow keys turn and tilt the figure, plus and minus zoom, F switches between the close-up and the full
            figure, question mark opens help.
          </p>
          <ViewVoice view={view} />
        </>
      )}

      <Progress
        catalog={catalog}
        mask={mask}
        tour={tour}
        title={chosen?.title}
        hasPhoto={Boolean(chosen?.previewUrl)}
        isClear={isClear}
        isTouch={isTouch}
        isReduced={isReduced}
      />

      {status === CATALOG_STATUS.error && (
        <Failure title="The masks didn’t load" action="Try again" onAction={() => retry(() => catalog.load())}>
          Check your connection and try again.
        </Failure>
      )}
      {mask.stage === STAGE_STATUS.failed && (
        <Failure title="The 3D view didn’t load" action="Reload" onAction={() => window.location.reload()}>
          Check your connection and reload the page.
        </Failure>
      )}
      {failedId !== null && (
        <Failure
          title={`${catalog.find(failedId)?.title ?? 'The mask'} didn’t load`}
          action="Try again"
          onAction={() =>
            retry(async () => {
              const loading = mask.retry()
              if (failedId !== id) await navigate(maskPath(failedId), { replace: true, state })
              await loading
            })
          }
        >
          {failureHint(shownId !== null, hasStrip)}
        </Failure>
      )}

      <Tour
        tour={tour}
        view={view}
        mask={mask}
        isTouch={isTouch}
        isReduced={isReduced}
        isHidden={isHelpOpen}
        sceneRef={scene}
      />

      {hasStrip && <MaskStrip items={items} currentId={id} mask={mask} linkState={state} hintId={hintId} />}

      <Link
        {...TINTED}
        to="/"
        className={styles.back}
        onClick={(event) => {
          if (!isPlainClick(event)) return
          event.preventDefault()
          leave()
        }}
      >
        <Icon name="back" />
        <span>All masks</span>
      </Link>

      {hasStage && <ViewControls view={view} isShown={isShown} onHelp={() => setHelpOpen(true)} helpRef={helpButton} />}

      {isHelpOpen && (
        <Help
          tour={tour}
          isShown={isShown}
          onShow={() => tour.open(hasStrip)}
          onReset={() => view.reset()}
          onClose={() => {
            setHelpOpen(false)
            helpButton.current?.focus()
          }}
        />
      )}
      <MaskWaveTint mask={mask} page={page} />
    </div>
  )
})

/** Какую маску тур предлагает надеть: соседнюю с той, что на сцене. */
const hintOf = (tour: TourStore, items: CatalogStore['items'], id: string): string | null => {
  if (tour.phase !== TOUR_PHASE.step || tour.step !== TOUR_STEP.swap) return null
  const index = items.findIndex((item) => item.id === id)
  return (items[index + 1] ?? items[index - 1])?.id ?? null
}

const failureHint = (hasLastMask: boolean, hasChoice: boolean): string => {
  if (hasLastMask) return 'The last mask stays on.'
  return hasChoice ? 'Try again or pick another one.' : 'Check your connection and try again.'
}

type ProgressProps = {
  catalog: CatalogStore
  mask: MaskStore
  tour: TourStore
  /** Название выбранной маски. */
  title: string | undefined
  hasPhoto: boolean
  /** Сцену уже ничто не закрывает. */
  isClear: boolean
  isTouch: boolean
  isReduced: boolean
}

/**
 * Что происходит с маской и туром. Видимая плашка меняется с каждым процентом, поэтому программе чтения с экрана
 * достаётся отдельный текст: он меняется только вместе с состоянием.
 */
const Progress = observer(function Progress({ tour, isTouch, isReduced, ...rest }: ProgressProps) {
  const { note, spoken, isReady } = describe(rest)
  const tourSpoken = isReady ? spokenTour(tour, isTouch, isReduced) : null
  const isFarewell = tour.phase === TOUR_PHASE.farewell && !isReduced
  // Плашка тура занимает то же место, а ход загрузки виден и под маской в ряду
  const shownNote = isFarewell && isReady ? farewellText(isTouch) : tour.isOn ? null : note
  return (
    <>
      <Spoken isStatus>{tourSpoken ?? spoken}</Spoken>
      {shownNote !== null && (
        <p {...TINTED} aria-hidden="true" className={styles.note}>
          {shownNote}
        </p>
      )}
    </>
  )
})

type Description = { note: string | null; spoken: string; isReady?: boolean }

const describe = ({
  catalog,
  mask,
  title,
  hasPhoto,
  isClear,
}: Pick<ProgressProps, 'catalog' | 'mask' | 'title' | 'hasPhoto' | 'isClear'>): Description => {
  if (mask.stage === STAGE_STATUS.unsupported) {
    const text = hasPhoto ? '3D is off in this browser. Showing a photo.' : '3D is off in this browser.'
    return { note: text, spoken: text }
  }
  if (mask.stage === STAGE_STATUS.failed || mask.failedId !== null || catalog.status === CATALOG_STATUS.error) {
    return { note: null, spoken: '' }
  }
  if (title === undefined) return { note: 'Loading', spoken: 'Loading' }
  if (mask.status !== MASK_STATUS.ready) {
    return { note: `Loading ${Math.round(mask.progress * 100)}%`, spoken: `Loading ${title}` }
  }
  return isClear
    ? { note: null, spoken: `${title} is ready.`, isReady: true }
    : { note: null, spoken: `Loading ${title}` }
}

type FailureProps = { title: string; children: ReactNode; action: string; onAction: () => void }

const Failure = ({ title, children, action, onAction }: FailureProps) => (
  <div {...TINTED} role="alert" className={styles.failure} data-long={isLongTitle(title) || undefined}>
    <p className={styles.failureTitle}>{title}</p>
    <p>{children}</p>
    <button type="button" onClick={onAction}>
      {action}
    </button>
  </div>
)
