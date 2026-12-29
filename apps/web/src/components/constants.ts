/** Название длиннее этого набираем мельче. */
export const LONG_TITLE_LENGTH = 28

/** До скольких масок включительно сетка списка держит меньше колонок. */
export const FEW_MASKS = 7
export const SOME_MASKS = 20

/** Поворот кнопкой и клавишей, радианы. С Shift клавиша поворачивает втрое дальше. */
export const BUTTON_TURN = Math.PI / 8
export const KEY_TURN = Math.PI / 12
export const KEY_TURN_FAST = Math.PI / 4
/** Наклон клавишей, радианы. */
export const KEY_TILT = (8 * Math.PI) / 180

/** Сколько вид должен простоять, мс, чтобы его проговорили: за каждым нажатием программа чтения с экрана не угонится. */
export const VOICE_DELAY = 500
/** До скольких градусов округляем поворот в речи. */
export const VOICE_TURN_STEP = 15
/** Наклон меньше этого, радианы, вслух не называем. */
export const VOICE_TILT_MIN = 0.1

/** Как часто показ тура двигает фигуру, мс. Между шагами её плавно ведёт камера. */
export const TOUR_BEAT = 80
/** Паузы тура, мс: похвала после шага, ожидание, пока посетитель занят сам, и прощание. */
export const TOUR_PAUSE = { praise: 750, resume: 1300, farewell: 3200 } as const

/** Воздух между стопами и нижней панелью или краем экрана, px: на повороте ближняя стопа выходит за низ кадра. */
export const FEET_AIR = 16
