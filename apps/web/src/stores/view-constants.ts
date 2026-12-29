/** Планы вида: фигура целиком, лицо и голова, маска крупно. */
export const VIEW_PLAN = {
  full: 'full',
  close: 'close',
  detail: 'detail',
} as const

export type ViewPlan = (typeof VIEW_PLAN)[keyof typeof VIEW_PLAN]

/** Масштаб каждого плана. */
export const PLAN_ZOOM = { full: -1, close: 0, detail: 1 } as const satisfies Record<ViewPlan, number>

/** Пределы масштаба: дальше общего плана камера не отходит, ближе `ZOOM_MAX` не подходит. */
export const ZOOM_MIN = PLAN_ZOOM.full
export const ZOOM_MAX = 2

/** Одно нажатие «ближе» или «дальше». Между общим и близким планом остановок нет, там шаг — весь промежуток. */
export const ZOOM_STEP = 0.5

/** Стартовый поворот вокруг вертикали, радианы: маска смотрит к свету, и в тени видны оба глаза. */
export const MASK_TURN = -0.34

/** Пределы наклона, радианы: отрицательный — камера ниже лица, положительный — выше. */
export const TILT_MIN = -0.5
export const TILT_MAX = 0.6

/** Полосы экрана, занятые интерфейсом, CSS-пиксели. */
export type Insets = {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
