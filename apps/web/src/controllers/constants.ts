import type { FrameOptions } from '#src/engine/types'

import type { SpringRate } from './types'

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

/** Кадры, которые просит фигура. Шагает она после камеры: стопы поворачивает та. */
export const FIGURE_FRAMES = {
  /** Под пальцем время настоящее даже после подвисания: тело сразу там, где палец. */
  held: { isLast: true, deltaMax: 0.4 },
  moving: { isLast: true },
  idle: { isLast: true, fps: 30 },
} as const satisfies Record<string, FrameOptions>

/** Шаг пружин тела, секунды: с ним итог почти не зависит от частоты кадров. */
export const WAVE_STEP = 0.004
/** Насколько быстро расчёт замечает новую скорость поворота, 1/с. */
export const WAVE_SPEED_RATE = 40
/** Самое большое ускорение, рад/с², которое чувствует ткань. */
export const WAVE_ACCELERATION_MAX = 90

/** Пружины тела. Каждое следующее звено мягче и догоняет предыдущее. */
export const WAVE_SPRING = {
  hips: { stiffness: 34, damping: 0.8 },
  chest: { stiffness: 19, damping: 0.62 },
  arm: { stiffness: 15, damping: 0.52 },
  fore: { stiffness: 13, damping: 0.5 },
  shift: { stiffness: 13, damping: 0.6 },
  drop: { stiffness: 17, damping: 0.5 },
  roll: { stiffness: 15, damping: 0.6 },
  flare: { stiffness: 13, damping: 0.6 },
  cloth: { stiffness: 11, damping: 0.32 },
  tip: { stiffness: 8.5, damping: 0.28 },
  sleeve: { stiffness: 14, damping: 0.34 },
  heel: { stiffness: 14, damping: 0.85 },
} as const satisfies Record<string, SpringRate>

/** Насколько звено уходит от предыдущего, радианы. Предел мягкий. */
export const JOINT_LIMIT = { hips: 0.14, chest: 0.4, arm: 0.34, fore: 0.3 } as const
/** Шея: насколько голова уходит от груди, радианы. Дальше голову держит грудь. */
export const NECK_LIMIT = 0.96

/** Куда поворот уводит тело: доля от скорости, рад/с, или ускорения, рад/с², и предел. Метры и радианы. */
export const WAVE_PULL = {
  shift: { speed: -0.011, limit: 0.035 },
  drop: { speed: 0.0085, limit: 0.03 },
  roll: { speed: -0.022, limit: 0.08 },
  flare: { speed: 0.055, limit: 0.26 },
  clothX: { speed: 0.03, acceleration: 0.006, limit: 0.26 },
  clothZ: { speed: -0.03, limit: 0.16 },
  sleeve: { speed: -0.05, acceleration: -0.004, limit: 0.3 },
  /** Пятка отрывается уже на медленном повороте, со скорости `from`. */
  heel: { speed: 0.5, from: 0.1, limit: 0.3 },
} as const
/** Концы пояса идут за полами с большим размахом. */
export const TIP_SHARE = { x: 1.35, z: 1.2 } as const
/** Пятка передней ноги поднимается меньше задней. */
export const FRONT_HEEL_SHARE = 0.5
/** Крен корпуса чуть наклоняет его вперёд, а голова держится прямее. */
export const ROLL_SHARE = { lean: 0.5, tilt: -0.35 } as const

/** Голова опережает поворот: на сколько секунд, не дальше скольких радиан и как быстро, 1/с. */
export const HEAD_LEAD = { time: 0.045, limit: 0.2, rate: 30 } as const

/** Кивок при смене маски: жёсткость, 1/с, толчок головы, рад/с, и подседа, м/с. */
export const NOD = { stiffness: 12, push: 2.4, drop: 0.12 } as const
/** Пределы наклона головы, радианы: назад и вперёд. */
export const NOD_LIMIT = { min: -0.4, max: 0.45 } as const

/** Покой, секунды: когда начинается, за сколько нарастает, за сколько гаснет от действия и когда засыпает. */
export const IDLE = { pause: 2.5, ramp: 2, fade: 0.25, sleep: 40 } as const
/** Сколько секунд после действия покой гаснет быстро. */
export const IDLE_FADE_WINDOW = 1

/** Движения покоя: размах в радианах и метрах, период в секундах. */
export const IDLE_SWAY = { angle: 0.11, period: 9, slowAngle: 0.035, slowPeriod: 13.7, headLag: 0.45 } as const
/** Сколько от поворота корпуса берёт каждая часть. */
export const IDLE_SHARE = { hips: 0.4, chest: 0.8, arm: -0.25, fore: -0.15, cloth: -0.3, tip: -0.4 } as const
export const IDLE_WEIGHT = { shift: 0.014, drop: 0.003, roll: 0.012, period: 11.3 } as const
/** Дыхание: колени подседают чуть раньше вдоха, на `dropLead` секунд. */
export const IDLE_BREATH = { drop: 0.004, dropLead: 0.67, period: 4.2 } as const
export const IDLE_HEAD = { angle: 0.012, nodPeriod: 5.3, tiltPeriod: 7.7 } as const
/** Мелкие движения: раз в `period` секунд по очереди кулак, плечо и наклон головы. */
export const IDLE_GESTURE = { period: 7, fistR: 0.22, fistL: -0.08, shrugL: 0.05, shrugR: 0.03, tilt: 0.05 } as const
/** Насколько покой слабее на крупном плане. */
export const IDLE_ZOOM_DAMPING = 0.65

/** Взгляд: как быстро голова находит точку и как быстро отпускает, 1/с, и пределы, радианы. */
export const GAZE = { rate: 14, returnRate: 6, yaw: 0.7, up: 0.28, down: 0.32 } as const
/** Сила взгляда: за курсором и за пальцем. */
export const GAZE_FORCE = { cursor: 0.85, touch: 0.55 } as const
/** Насколько взгляд слабее на крупном плане: маску рассматривают. */
export const GAZE_ZOOM_DAMPING = 0.7
/** Между этими поворотами фигуры, радианы, взгляд слабеет до нуля: спиной она не следит. */
export const GAZE_TURN = { from: 1.05, to: 1.9 } as const
/** До точки экрана столько высот сцены: чем ближе, тем сильнее поворот. `yawMax` — поворот к краю широкого экрана. */
export const GAZE_DISTANCE = { yaw: 0.62, yawMax: 0.75, nod: 0.8, nodShare: 0.6 } as const

/** Медленнее и ближе к цели движение тела закончено: радианы, метры и то же в секунду. */
export const BODY_REST = { distance: 5e-4, speed: 4e-3 } as const
