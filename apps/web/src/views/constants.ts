import type { BodyOffsets, FitCorrection, Side } from './types'

/** Габариты, в которые вписывается маска, метры. */
export const MASK_WIDTH = 0.26
export const MASK_HEIGHT = 0.24

/** Середина маски по высоте относительно глаз, метры. */
export const MASK_CENTER_Y = -0.02

/** Посадка без поправок. */
export const NO_CORRECTION: FitCorrection = { scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0] }

/**
 * Циклорама: пол, стена и скругление между ними, метры. Пол и стена уходят далеко за любой кадр. Скругление начинается за
 * задней стопой при любом повороте фигуры: иначе стопа утонула бы в нём.
 */
export const ROOM = { width: 16, height: 6, floorFront: 8, wallZ: -0.8, cornerRadius: 0.2 } as const

/**
 * Наклон нормалей пола от вертикали стены, радианы; у честного пола было бы π/2. Свет идёт низко, и честный пол
 * получился бы почти чёрным.
 */
export const FLOOR_NORMAL_ANGLE = 0.76
/**
 * Где нормали поворачиваются от пола к стене: путь от начала скругления, метры, и число полос. Поворот идёт по стене, а не
 * по полу: снизу пол виден почти с ребра, и переход на нём сжался бы в линию.
 */
export const FLOOR_NORMAL_BLEND = { from: 0, to: 1.2, steps: 64 } as const

/**
 * Перед фигурой пол выходит из-под лампы и темнел бы полосой у нижнего края кадра. Между этими расстояниями от фигуры,
 * метры, освещение плавно сменяется ровным, `level` — доля от цвета стены.
 */
export const FLOOR_FRONT = { from: 0.1, to: 2.4, level: 0.98 } as const

/** Приём тени на полу выше самого пола, метры: свет скользит вдоль него, и на плоскости тень рябит. */
export const FLOOR_SHADOW_LIFT = 0.025

/**
 * Боковой свет. Положения — относительно точки лица, метры. На общем плане конус шире, а цель ниже: в кадре вся фигура
 * и пол.
 */
export const KEY_LIGHT = {
  intensity: 3.75,
  angle: { close: 0.52, full: 0.72 },
  /** На сколько цель опускается к общему плану. */
  targetDrop: 0.38,
  penumbra: 0.7,
  wide: { position: [-2.9, -0.836, 4.2], target: [0.1, -0.236, -0.3] },
  portrait: { position: [-1.35, -1.496, 4.5], target: [0.05, -0.286, -0.3] },
} as const

/** Ниже над полом лампа не опускается, метры: иначе тень у передней стопы рябит. */
export const KEY_LIGHT_FLOOR_MIN = 0.04

/** Мягкий свет с другой стороны, чтобы теневая щека не проваливалась. */
export const FILL_LIGHT = { intensity: 0.2, position: [4, 2.6, 1.4] } as const

export const AMBIENT_INTENSITY = 0.72

export const SHADOW = { near: 1.5, far: 9, radius: 2.2, bias: -0.00015, normalBias: 0.006 } as const
export const SHADOW_MAP_SIZE = 4096
/** На телефоне и планшете: карта в четыре раза меньше. */
export const SHADOW_MAP_SIZE_TOUCH = 2048

/** Половина угла, который охватывает карта тени, радианы: постоянная часть и прибавка на метр высоты кадра. */
export const SHADOW_ANGLE = { base: 0.13, perMeter: 0.1 } as const

/** Светлые полосы в отражениях: яркость, ширина, высота и место вокруг маски, метры. */
export const SOFTBOXES = [
  // Длинный слева, узкий справа, полоса сверху
  { brightness: 4, size: [0.5, 3.6], position: [-2.4, 0.4, 1.8] },
  { brightness: 2, size: [0.25, 2.6], position: [2.6, 0.2, 0.9] },
  { brightness: 1.6, size: [2.8, 0.45], position: [0, 2.6, 1.2] },
] as const

/** Слой мешей, которые видит только проход тени: на экран они не попадают. */
export const SHADOW_LAYER = 1

/** Лёгкая копия маски, которая бросает тень вместо неё. Так её называет сервер: `SHADOW_NODE_NAME` в контрактах. */
export const MASK_SHADOW_MESH = 'mask_shadow'

/** Кости фигуры и их предки. В модели они называются так же, а оси у всех мировые. */
export const BONE_PARENTS = {
  hips: null,
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  clavL: 'chest',
  armL: 'clavL',
  foreL: 'armL',
  handL: 'foreL',
  sleeveL: 'foreL',
  thighL: 'hips',
  shinL: 'thighL',
  footL: 'shinL',
  clavR: 'chest',
  armR: 'clavR',
  foreR: 'armR',
  handR: 'foreR',
  sleeveR: 'foreR',
  thighR: 'hips',
  shinR: 'thighR',
  footR: 'shinR',
  // Полы рубахи, спереди и сзади
  skirtFL: 'hips',
  skirtBL: 'hips',
  skirtFR: 'hips',
  skirtBR: 'hips',
  // Концы пояса из двух звеньев
  tailL: 'hips',
  tipL: 'tailL',
  tailR: 'hips',
  tipR: 'tailR',
} as const

export const SIDES = ['L', 'R'] as const satisfies readonly Side[]

/** Меши фигуры, которые бросают тень вместо видимых. */
export const FIGURE_SHADOW_MESHES: readonly string[] = ['bodyShadow', 'skullShadow', 'cordShadow']
/** Шнур, на котором держится маска, и его тень. */
export const FIGURE_CORD_MESHES: readonly string[] = ['cord', 'cordShadow']

/** Тело в стойке, ничего не движется. */
export const STILL_BODY: BodyOffsets = {
  hips: 0,
  chest: 0,
  head: 0,
  nod: 0,
  tilt: 0,
  lean: 0,
  roll: 0,
  shift: 0,
  drop: 0,
  breath: 0,
  shrugL: 0,
  shrugR: 0,
  armL: 0,
  armR: 0,
  foreL: 0,
  foreR: 0,
  flare: 0,
  fistL: 0,
  fistR: 0,
  heel: 0,
  heelF: 0,
  clothX: 0,
  clothZ: 0,
  tipX: 0,
  tipZ: 0,
  sleeve: 0,
}

/** Нога не распрямляется до конца: у прямой колено дрожит между двумя решениями. Доля полной длины. */
export const LEG_REACH_MAX = 0.998
/** Кисть сгибается к рукояти не дальше, радианы. */
export const WRIST_BEND_MAX = 0.6

/** Половина сглаженной полосы на границе волны, CSS-пиксели. */
export const WAVE_EDGE = 1.5
/** Светлый ободок вдоль границы: прибавка яркости и ширина, CSS-пиксели. */
export const WAVE_RING = { brightness: 0.2, width: 13 } as const
/** Радиус, при котором границы на экране нет, CSS-пиксели: любой экран целиком внутри. */
export const WAVE_NO_EDGE = 1e5
/** С какой стороны границы видно маску. */
export const WAVE_SIDE = { both: 0, inside: 1, outside: -1 } as const

/** Чёткость букв на стене под углом. */
export const WORD_ANISOTROPY = 8

/** Шрифт надписи тот же, что у заголовков сайта: `--font-display` в styles.css. */
export const WORD_FONT = {
  family: 'Big Shoulders Stencil',
  fallback: "'Arial Narrow', Impact, sans-serif",
  weight: 800,
} as const
/** Расстояние между строками, доля кегля. */
export const WORD_LINE = 0.87
/** Слово длиннее этого, букв, делится на строки. */
export const WORD_LETTERS_MAX = 16
/** Поле вокруг букв на рисунке, CSS-пиксели: на стене они сглаживаются, и краю нужно место. */
export const WORD_MARGIN = 2
/** Точек рисунка на CSS-пиксель и самая большая его сторона. */
export const WORD_DENSITY = 2
export const WORD_IMAGE_MAX = 4096
