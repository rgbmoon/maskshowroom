import type { PhoneModel, QualityLevel } from './types'

/** Потолок плотности: на экранах 3x разницы не видно, а пикселей вдвое больше. */
export const PIXEL_RATIO_MAX = 2

/**
 * Лестница качества: каждая следующая ступень дешевле. Сначала уходит то, что меньше видно и больше экономит. Тень через
 * кадр отстаёт на быстром повороте, 30 кадров меняют само движение, а покой — часть характера, поэтому они в конце.
 */
export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { pixelRatio: 2, shadowShare: 1, shadowEvery: 1, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1.5, shadowShare: 1, shadowEvery: 1, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1.5, shadowShare: 0.5, shadowEvery: 1, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1.25, shadowShare: 0.5, shadowEvery: 1, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1, shadowShare: 0.5, shadowEvery: 1, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1, shadowShare: 0.5, shadowEvery: 2, fps: Infinity, isIdleAllowed: true },
  { pixelRatio: 1, shadowShare: 0.5, shadowEvery: 2, fps: 30, isIdleAllowed: true },
  { pixelRatio: 1, shadowShare: 0.5, shadowEvery: 2, fps: 30, isIdleAllowed: false },
]

/** К какой частоте стремится сцена, даже если экран быстрее. */
export const TARGET_FPS = 60
/** Кадр медленный, если он во столько раз дольше обещанного. */
export const SLOW_FACTOR = 1.35
/** Первые кадры после смены ступени не считаются: они платят за новые буферы. */
export const SETTLE_FRAMES = 4
/** Один кадр дольше этого, мс, — подвисание вкладки, а не видеокарты. Два подряд — уже она. */
export const HANG = 250

/** По скольким кадрам судить: не меньше `duration` мс и `frames` кадров, а если кадры совсем долгие — `durationMax` мс. */
export const JUDGE_WINDOW = { duration: 500, frames: 8, durationMax: 2000 } as const
/** Когда вниз: доля медленных кадров окна и средний кадр, мс, с которого ступени идут по две. */
export const DESCENT = { slowShare: 0.5, doubleFrom: 45 } as const
/** Когда вверх: сколько мс и кадров без потолка частоты прошло на ступени и какая доля медленных среди них допустима. */
export const CLIMB = { wait: 20_000, frames: 240, slowShare: 0.03 } as const
/** Подъём, после которого за `trial` мс пришлось спуститься, не удался: следующий вдвое позже, но не позже `waitMax`. */
export const CLIMB_RETRY = { trial: 10_000, waitMax: 320_000 } as const
/** Когда менять: посреди жеста — только если средний кадр дольше `urgentFrom` мс, в покое — через `rest` мс. */
export const LEVEL_CHANGE = { urgentFrom: 50, rest: 3000 } as const

/**
 * Проба до первого показа: сколько кадров не считается, сколько их в пробе и сколько из них медленных, чтобы спуститься,
 * сколько мс она длится без самого первого кадра. Ступени с потолком частоты по скорости одного кадра не выбрать.
 */
export const TUNING = { settleFrames: 2, frames: 6, slowFrames: 4, limit: 900, levelMax: 5 } as const

/** Слабые телефоны для проверки руками. Скрипт измерен на замедленном процессоре, цена точек и треугольников — допущение. */
export const PHONES = {
  mid: { script: 2.9, megapixel: 3.3, megatriangle: 17, heat: null },
  weak: { script: 6.5, megapixel: 10, megatriangle: 55, heat: null },
  hot: { script: 6.5, megapixel: 10, megatriangle: 55, heat: { from: 20, duration: 15, factor: 2 } },
} as const satisfies Record<string, PhoneModel>
/** Экран такого телефона, CSS-пиксели: точки считаются на нём, какое бы ни было окно. */
export const PHONE_SCREEN = { width: 390, height: 844 } as const
/** Полная карта тени на таком телефоне и сколько стоит её точка по сравнению с точкой экрана. */
export const PHONE_SHADOW = { size: 2048, pixelCost: 0.1 } as const
/** Как часто обновляется подпись проверки, мс. */
export const REHEARSAL_REPORT_EVERY = 300

/** Самый длинный шаг анимации, секунды: после паузы движение продолжается, а не прыгает. */
export const FRAME_DELTA_MAX = 0.1

/**
 * На сколько раньше срока выдаётся редкий кадр, мс. Экран показывает кадры через равные доли секунды, и без запаса
 * опоздание на доли миллисекунды откладывало бы кадр до следующей.
 */
export const FRAME_EARLY = 4

/** Пауза, секунды, после которой кадры уже не идут подряд: анимация начинается с нуля, а не с прошлого кадра. */
export const FRAME_GAP_MAX = 0.05

/** Нажатие: сдвиг меньше `distance` CSS-пикселей и короче `duration` мс. */
export const TAP = { distance: 10, duration: 260 } as const
/** Двойное нажатие: пауза между двумя, мс, и расстояние между ними, CSS-пиксели. */
export const DOUBLE_TAP = { pause: 340, distance: 40 } as const

/** Отрезок движения перед отпусканием, мс, по которому считается скорость. Палец стоял дольше — скорость нулевая. */
export const RELEASE_WINDOW = 90

/** Наименьшее расстояние между пальцами, CSS-пиксели: у сведённых вплотную отношение расстояний скачет. */
export const PINCH_SPREAD_MIN = 24

/** Во сколько раз пиксель колеса меняет масштаб, в логарифме: щипок на трекпаде присылает числа намного меньше. */
export const WHEEL_RATE = 0.002
export const WHEEL_PINCH_RATE = 0.01
/** Самый большой шаг за одно событие колеса, в логарифме. */
export const WHEEL_STEP_MAX = 0.3
/** Сколько пикселей в строке и странице: некоторые браузеры считают прокрутку ими. */
export const WHEEL_LINE = 16
export const WHEEL_PAGE = 800

/** Место, которое three.js оставил в шейдере под свою тональную кривую. */
export const TONE_MAPPING_PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }'

/**
 * Кривая ярких тонов. До порога `knee` цвет не меняется совсем, выше самый сильный канал плавно сжимается к единице, а
 * остальные — во столько же раз. Поэтому оттенок маски остаётся прежним и ни один канал не обрезается; белыми выходят
 * только блики, которые белы сами.
 *
 * На экране оттенок маски всё же уходит до 6° по OKLCH: его даёт окрашенный свет комнаты, это перекличка, а не ошибка.
 */
export const TONE_MAPPING = /* glsl */ `
float toneScale( float peak ) {
  const float knee = 0.76;
  if ( peak <= knee ) return 1.0;

  float range = 1.0 - knee;
  return ( 1.0 - range * range / ( peak + range - knee ) ) / peak;
}

vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  return color * toneScale( max( color.r, max( color.g, color.b ) ) );
}`
