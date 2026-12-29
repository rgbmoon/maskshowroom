import type { FigureRig } from '#src/views/types'

/**
 * Данные фигуры из `figure.glb` и `figure-lite.glb`: меняются вместе с моделью. Метры и градусы, оси фигуры: X влево от
 * неё, Y вверх, Z вперёд. Точки сняты в нейтральной позе модели, стойку задаёт `pose`.
 */
export const FIGURE_RIG: FigureRig = {
  slots: {
    // Маска: поверхность лица на уровне глаз
    face: { bone: 'head', position: [0, 1.616, 0.078], rotation: [0, 0, 0] },
    // Шлем, шляпа
    head: { bone: 'head', position: [0, 1.732, -0.014], rotation: [0, 0, 0] },
    // Нагрудник, накидка
    chest: { bone: 'chest', position: [0, 1.3, 0.135], rotation: [0, 0, 0] },
    // Клинок за спиной
    back: { bone: 'chest', position: [0, 1.3, -0.135], rotation: [0, 180, 0] },
    // Ножны
    belt: { bone: 'hips', position: [0.175, 1.02, 0.03], rotation: [0, 0, 0] },
    // Наплечники
    shoulderL: { bone: 'clavL', position: [0.185, 1.43, -0.025], rotation: [0, 0, 0] },
    shoulderR: { bone: 'clavR', position: [-0.185, 1.43, -0.025], rotation: [0, 0, 0] },
    // Наручи
    foreL: { bone: 'foreL', position: [0.42, 1.06, 0.02], rotation: [0, 0, 0] },
    foreR: { bone: 'foreR', position: [-0.42, 1.06, 0.02], rotation: [0, 0, 0] },
    // Поножи
    shinL: { bone: 'shinL', position: [0.152, 0.25, 0.045], rotation: [0, 0, 0] },
    shinR: { bone: 'shinR', position: [-0.152, 0.25, 0.045], rotation: [0, 0, 0] },
    // Клинок, веер: +Y идёт сквозь кулак вдоль рукояти к большому пальцу, +Z — вдоль предплечья
    handL: { bone: 'handL', position: [0.4978, 0.9296, 0.0699], rotation: [70.25, 32.7, 10.97] },
    handR: { bone: 'handR', position: [-0.4978, 0.9296, 0.0699], rotation: [70.25, -32.7, -10.97] },
  },
  sole: { heel: -0.045, ball: 0.115, toe: 0.15 },
  // Клинок отведён: правая нога впереди, обе кисти сведены на рукояти у правого бедра
  pose: {
    hips: { offset: [0, -0.135, 0], rotation: [9, 14, 2] },
    spine: [5, -16, -1],
    chest: [4, -22, -3],
    head: [0, 0, 0],
    arms: {
      L: { clavicle: [0, 0, 4], upper: [-0.1, -0.8, 0.59], fore: [-0.86, -0.42, 0.28], grip: [-0.62, -0.22, -0.75] },
      R: { clavicle: [0, 0, 2], upper: [-0.58, -0.76, -0.3], fore: [-0.16, -0.82, 0.55], grip: [-0.62, -0.22, -0.75] },
    },
    legs: {
      L: { foot: [0.2, -0.34], yaw: 58, knee: [0.62, 0, 0.8], isRear: true },
      R: { foot: [-0.16, 0.26], yaw: -8, knee: [-0.25, 0, 1], isRear: false },
    },
  },
}
