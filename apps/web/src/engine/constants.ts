/** Потолок плотности: на экранах 3x разницы не видно, а пикселей вдвое больше. */
export const PIXEL_RATIO_MAX = 2

/** Самый длинный шаг анимации, секунды: после паузы движение продолжается, а не прыгает. */
export const FRAME_DELTA_MAX = 0.1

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
 * Кривая Khronos PBR Neutral без вычитания подсветки: то темнило бы тёмные маски. До `start` цвет проходит как есть,
 * выше плавно сжимается к единице и немного теряет насыщенность.
 */
export const TONE_MAPPING = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  const float start = 0.76;
  const float desaturation = 0.15;

  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < start ) return color;

  float range = 1.0 - start;
  float newPeak = 1.0 - range * range / ( peak + range - start );
  color *= newPeak / peak;
  return mix( vec3( newPeak ), color, 1.0 / ( desaturation * ( peak - newPeak ) + 1.0 ) );
}`
