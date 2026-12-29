/** Потолок плотности: на экранах 3x разницы не видно, а пикселей вдвое больше. */
export const PIXEL_RATIO_MAX = 2

/** Самый длинный шаг анимации, секунды: после паузы движение продолжается, а не прыгает. */
export const FRAME_DELTA_MAX = 0.1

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
