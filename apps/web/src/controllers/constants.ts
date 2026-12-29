/** Так сервер отвечает на ссылку, срок которой истёк. */
export const LINK_EXPIRED_STATUS = 403

/** Модель фигуры: на телефоне и планшете — лёгкая. Адрес даёт сборка. */
export const FIGURE_URL = {
  desktop: new URL('../assets/figure/figure.glb', import.meta.url).href,
  touch: new URL('../assets/figure/figure-lite.glb', import.meta.url).href,
} as const

/** Сколько готовая маска ждёт фигуру, секунды: дальше она показывается одна. */
export const FIGURE_WAIT = 6

/** Высота лица над полом, метры: столько даёт стойка фигуры. На неё встают свет, камера и маска, пока фигуры нет. */
export const FACE_HEIGHT = 1.4684
/** Верх головы над точкой лица, метры. */
export const HEAD_TOP = 0.13

/** Вертикальный угол обзора, градусы: узкий, чтобы вблизи не искажать пропорции маски. */
export const CAMERA_FOV = 22
export const CAMERA_NEAR = 0.1
export const CAMERA_FAR = 20
/** Ближе к лицу камера не подходит, метры: дальше приближает угол обзора, иначе камера въехала бы в нос и рога. */
export const CAMERA_DISTANCE_MIN = 0.5
/** Ниже над полом камера не опускается, метры. */
export const CAMERA_FLOOR_MIN = 0.12

/** Соотношение сторон, ниже которого экран считается портретным. */
export const PORTRAIT_ASPECT = 0.95
/** Уже этого кадр не подстраивается: камера ушла бы за край комнаты. */
export const ASPECT_MIN = 0.25

/** Высота кадра у лица, метры. На портретном экране её задаёт ширина `width`, но в пределах от `min` до `max`. */
export const FRAME_HEIGHT = {
  wide: { full: 1.92, close: 0.76, detail: 0.34 },
  portrait: {
    full: { width: 0.8, min: 2.05, max: Infinity },
    close: { width: 0.6, min: 0.86, max: 1.12 },
    detail: { width: 0.3, min: 0.5, max: Infinity },
  },
  limit: 0.12,
} as const
/** Крупный план всегда ближе близкого, даже на очень узком экране: доля от его высоты. */
export const DETAIL_SHARE_MAX = 0.75

/** Воздух над головой: на близком плане метры, на общем — доля того, что осталось от кадра без фигуры. */
export const HEAD_AIR = { wide: 0.13, portrait: 0.24, fullShare: 0.6 } as const

/** На сколько лицо сдвинуто вправо, доля ширины: слева остаётся место названию. Полный сдвиг — с `fullAspect`. */
export const FACE_SHIFT = { share: 0.075, fullAspect: 1.3 } as const

/** Пружины с критическим затуханием, 1/с. */
export const SPRING = { turn: 24, tilt: 22, zoom: 11 } as const
/** Инерция поворота: затухание, 1/с, и самая большая начальная скорость, рад/с. */
export const GLIDE = { friction: 5.5, speedMax: 5 } as const
/** Ближе к цели движение закончено: радианы и единицы масштаба. На экране это доли пикселя. */
export const REST_DISTANCE = 2e-4

/** Насколько поворот медленнее с каждой единицей масштаба. */
export const TURN_ZOOM_DAMPING = 0.8
/** Масштаб по двойному нажатию на близком плане. */
export const DOUBLE_TAP_ZOOM = 0.8
/** Сколько колесо молчит, секунды, пока его жест не считается законченным. */
export const WHEEL_IDLE = 0.15
/** На сколько надо повести назад, единицы масштаба, чтобы жест сменил сторону. */
export const ZOOM_BACKTRACK = 0.04
