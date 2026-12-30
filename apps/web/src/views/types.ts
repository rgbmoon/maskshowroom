import type { Object3D } from 'three'

import type { BONE_PARENTS, WAVE_SIDE } from './constants'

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

/** Поправки к посадке: поворот в градусах XYZ до неё, множитель масштаба и сдвиг в миллиметрах поверх неё. */
export type FitCorrection = {
  readonly scale: number
  readonly offset: Triple
  readonly rotation: Triple
}

/** Кадр глазами света: от него зависят место лампы и охват тени. */
export type LightFrame = {
  readonly isPortrait: boolean
  /** Высота кадра у маски, метры. */
  readonly height: number
  /** Насколько кадр отошёл от близкого плана к общему, от 0 до 1. */
  readonly fullShare: number
}

/** Сторона фигуры, а не зрителя: левая — со стороны +X. */
export type Side = 'L' | 'R'

export type BoneName = keyof typeof BONE_PARENTS

/** Точка крепления предмета: кость, место в нейтральной позе и поворот в градусах XYZ. */
export type FigureSlot = {
  readonly bone: BoneName
  readonly position: Triple
  readonly rotation: Triple
}

/** Рука: углы ключицы и направления плеча, предплечья и рукояти в кулаке. */
export type ArmPose = {
  readonly clavicle: Triple
  readonly upper: Triple
  readonly fore: Triple
  readonly grip: Triple
}

/** Нога: место стопы на полу (X и Z), её разворот в градусах и сторона, куда смотрит колено. */
export type LegPose = {
  readonly foot: readonly [number, number]
  readonly yaw: number
  readonly knee: Triple
  /** Задняя нога: её пятка отрывается сильнее. */
  readonly isRear: boolean
}

/** Стойка. Углы — градусы, от предыдущего звена; у головы — от направления вперёд. */
export type FigurePose = {
  readonly hips: { readonly offset: Triple; readonly rotation: Triple }
  readonly spine: Triple
  readonly chest: Triple
  readonly head: Triple
  readonly arms: Readonly<Record<Side, ArmPose>>
  readonly legs: Readonly<Record<Side, LegPose>>
}

/** Всё, что сцена знает о конкретной модели фигуры. */
export type FigureRig = {
  readonly slots: { readonly face: FigureSlot } & Readonly<Record<string, FigureSlot>>
  /** Пятка, подушечка и носок подошвы: расстояние вперёд от сустава стопы, метры. */
  readonly sole: { readonly heel: number; readonly ball: number; readonly toe: number }
  readonly pose: FigurePose
}

/** Концы подошвы: по ним пол рисует тень под стопой. */
export type Sole = {
  readonly heel: Object3D
  readonly toe: Object3D
}

/** Насколько тело ушло от стойки. Нули — стойка из данных модели. Углы — радианы, сдвиги — метры. */
export type BodyOffsets = {
  /** Поворот вокруг вертикали от направления стоп. */
  readonly hips: number
  readonly chest: number
  readonly head: number
  /** Наклон головы вперёд и к плечу. */
  readonly nod: number
  readonly tilt: number
  /** Наклон корпуса вперёд и вбок. */
  readonly lean: number
  readonly roll: number
  /** Перенос веса вбок и подсед. */
  readonly shift: number
  readonly drop: number
  /** Дыхание: от −1 на выдохе до 1 на вдохе. */
  readonly breath: number
  /** Подъём плеча. */
  readonly shrugL: number
  readonly shrugR: number
  /** Поворот плеча от груди и предплечья от плеча вокруг вертикали. */
  readonly armL: number
  readonly armR: number
  readonly foreL: number
  readonly foreR: number
  /** Локти от корпуса. */
  readonly flare: number
  /** Сжатие кулака. */
  readonly fistL: number
  readonly fistR: number
  /** Отрыв пятки задней и передней ноги; носок остаётся на полу. */
  readonly heel: number
  readonly heelF: number
  /** Полы рубахи: вбок и вперёд-назад. */
  readonly clothX: number
  readonly clothZ: number
  /** Концы пояса. */
  readonly tipX: number
  readonly tipZ: number
  readonly sleeve: number
}

export type WaveSide = (typeof WAVE_SIDE)[keyof typeof WAVE_SIDE]

/** Прямоугольник: на экране — CSS-пиксели от левого верхнего угла, `x` и `y` — его левый верхний угол. */
export type Rect = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Нарисованная надпись: белые буквы на чёрном и место на экране, под которое она набрана. */
export type Lettering = {
  readonly image: HTMLCanvasElement
  readonly place: Rect
}
