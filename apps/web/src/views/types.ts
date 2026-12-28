export type Triple = readonly [number, number, number]

/** Габариты модели в её собственных единицах. */
export type Bounds = {
  readonly min: Triple
  readonly max: Triple
}

/** Масштаб и сдвиг, которые ставят модель на лицо. */
export type Placement = {
  readonly scale: number
  readonly position: Triple
}

/** Поправки к автоматической посадке: множитель, сдвиг в миллиметрах, поворот в градусах XYZ. */
export type FitCorrection = {
  readonly scale: number
  readonly offset: Triple
  readonly rotation: Triple
}
