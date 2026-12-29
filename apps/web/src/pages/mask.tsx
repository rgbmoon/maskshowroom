import { observer } from 'mobx-react-lite'
import { useEffect, useEffectEvent, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'

import { MaskPicture } from '#src/components/mask-picture.tsx'
import { MaskStrip } from '#src/components/mask-strip.tsx'
import { Notice } from '#src/components/notice.tsx'
import { usePageTitle } from '#src/components/use-page-title'
import { isFromList, isLongTitle, isPlainClick, maskPath, paletteStyle } from '#src/components/utils'
import type { CatalogStore } from '#src/stores/catalog'
import { CATALOG_STATUS, MASK_STATUS, STAGE_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'
import type { CatalogItems } from '#src/stores/types'

import styles from './mask.module.css'

type MaskPageProps = {
  catalog: CatalogStore
  mask: MaskStore
  /** Страница открыта: пора загрузить и запустить сцену. */
  onStageNeeded: () => void
}

/** Одна маска на сцене. Какую показать, говорит адрес; канвас лежит под страницей, здесь только интерфейс поверх него. */
export const MaskPage = observer(function MaskPage({ catalog, mask, onStageNeeded }: MaskPageProps) {
  const { id = '' } = useParams()
  const { state } = useLocation() as { state: unknown }
  const navigate = useNavigate()
  const heading = useRef<HTMLHeadingElement>(null)
  const isLeaving = useRef(false)

  const { status, items } = catalog
  const { status: maskStatus, shown, shownId, failedId } = mask
  const chosen = catalog.find(id)
  const isKnown = chosen !== undefined
  // Название и цвета следуют за маской на сцене: пока грузится следующая, они прежние
  const visible = shownId === null ? chosen : catalog.find(shownId)
  const roomColor = shown?.roomColor ?? chosen?.roomColor
  const isMissing = status === CATALOG_STATUS.ready && !isKnown

  usePageTitle(isMissing ? 'Mask not found' : (visible?.title ?? null))

  useEffect(() => {
    onStageNeeded()
    void catalog.open()
    return () => mask.clear()
  }, [catalog, mask, onStageNeeded])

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

  /** К списку ведёт запись истории, из которой пришли; при прямом заходе её нет. Второй раз подряд увёл бы с сайта. */
  const leave = () => {
    if (isLeaving.current) return
    isLeaving.current = true
    void (isFromList(state) ? navigate(-1) : navigate('/'))
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) leave()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (isMissing) {
    return (
      <Notice>
        <h1>Mask not found</h1>
        <p>This mask is not on the wall. It may have been taken down.</p>
        <Link to="/">See all masks</Link>
      </Notice>
    )
  }

  const hasStrip = items.length > 1
  /** Нажатая кнопка исчезнет вместе с плашкой: фокус не должен потеряться. */
  const retry = (load: () => Promise<void>) => {
    void load()
    heading.current?.focus()
  }

  return (
    <div
      data-stage-page
      data-single={hasStrip ? undefined : true}
      className={styles.page}
      style={roomColor === undefined ? undefined : paletteStyle(roomColor)}
    >
      {shown === null && <Still mask={chosen} />}
      {hasStrip && <div className={styles.fade} />}

      <h1
        ref={heading}
        tabIndex={-1}
        className={styles.title}
        data-long={(visible && isLongTitle(visible.title)) || undefined}
      >
        {visible?.title}
      </h1>

      <Progress catalog={catalog} mask={mask} title={chosen?.title} hasPhoto={Boolean(chosen?.previewUrl)} />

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

      {hasStrip && <MaskStrip items={items} currentId={id} mask={mask} linkState={state} />}

      <Link
        to="/"
        className={styles.back}
        onClick={(event) => {
          if (!isPlainClick(event)) return
          event.preventDefault()
          leave()
        }}
      >
        <svg viewBox="0 0 26 26" aria-hidden="true">
          <path d="M23 13H4M12 5l-8 8 8 8" />
        </svg>
        <span>All masks</span>
      </Link>
    </div>
  )
})

const failureHint = (hasLastMask: boolean, hasChoice: boolean): string => {
  if (hasLastMask) return 'The last mask stays on.'
  return hasChoice ? 'Try again or pick another one.' : 'Check your connection and try again.'
}

/** Стена цвета маски и её снимок, пока сцене нечего показать. Закрывает канвас: комната на нём ещё нейтральная. */
const Still = ({ mask }: { mask: CatalogItems[number] | undefined }) => (
  <div className={styles.still} data-empty={mask === undefined || undefined}>
    {mask && (
      <MaskPicture key={mask.id} url={mask.previewUrl} imageClassName={styles.photo} blankClassName={styles.blank} />
    )}
  </div>
)

type ProgressProps = {
  catalog: CatalogStore
  mask: MaskStore
  /** Название выбранной маски. */
  title: string | undefined
  hasPhoto: boolean
}

/**
 * Что происходит с маской. Видимая плашка меняется с каждым процентом, поэтому программе чтения с экрана достаётся
 * отдельный текст: он меняется только вместе с состоянием.
 */
const Progress = observer(function Progress({ catalog, mask, title, hasPhoto }: ProgressProps) {
  const { note, spoken } = describe(catalog, mask, title, hasPhoto)
  return (
    <>
      <p role="status" className={styles.spoken}>
        {spoken}
      </p>
      {note !== null && (
        <p aria-hidden="true" className={styles.note}>
          {note}
        </p>
      )}
    </>
  )
})

const describe = (
  catalog: CatalogStore,
  mask: MaskStore,
  title: string | undefined,
  hasPhoto: boolean
): { note: string | null; spoken: string } => {
  if (mask.stage === STAGE_STATUS.unsupported) {
    const text = hasPhoto ? '3D is off in this browser. Showing a photo.' : '3D is off in this browser.'
    return { note: text, spoken: text }
  }
  if (mask.stage === STAGE_STATUS.failed || mask.failedId !== null || catalog.status === CATALOG_STATUS.error) {
    return { note: null, spoken: '' }
  }
  if (title === undefined) return { note: 'Loading', spoken: 'Loading' }
  return mask.status === MASK_STATUS.ready
    ? { note: null, spoken: `${title} is ready.` }
    : { note: `Loading ${Math.round(mask.progress * 100)}%`, spoken: `Loading ${title}` }
}

type FailureProps = { title: string; children: ReactNode; action: string; onAction: () => void }

const Failure = ({ title, children, action, onAction }: FailureProps) => (
  <div role="alert" className={styles.failure} data-long={isLongTitle(title) || undefined}>
    <p className={styles.failureTitle}>{title}</p>
    <p>{children}</p>
    <button type="button" onClick={onAction}>
      {action}
    </button>
  </div>
)
