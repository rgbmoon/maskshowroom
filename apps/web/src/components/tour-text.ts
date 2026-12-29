import type { TourStore } from '#src/stores/tour'
import { TOUR_PHASE, TOUR_STEP } from '#src/stores/tour-constants'
import type { TourStep } from '#src/stores/tour-constants'

type StepText = { title: string; hint: string }

const TOUCH: Record<TourStep, StepText> = {
  [TOUR_STEP.turn]: { title: 'Turn the figure', hint: 'Drag sideways with one finger.' },
  [TOUR_STEP.closer]: { title: 'Move in on the mask', hint: 'Spread two fingers, or tap twice.' },
  [TOUR_STEP.back]: { title: 'Step back', hint: 'Pinch until you see the whole figure.' },
  [TOUR_STEP.swap]: { title: 'Change the mask', hint: 'Tap another one in the row.' },
}

const MOUSE: Record<TourStep, StepText> = {
  [TOUR_STEP.turn]: { title: 'Turn the figure', hint: 'Drag it, or press the arrow keys.' },
  [TOUR_STEP.closer]: { title: 'Move in on the mask', hint: 'Scroll up, or press +.' },
  [TOUR_STEP.back]: { title: 'Step back', hint: 'Scroll down until you see the whole figure, or press F.' },
  [TOUR_STEP.swap]: { title: 'Change the mask', hint: 'Pick another one in the row, or press N.' },
}

export const stepText = (step: TourStep, isTouch: boolean): StepText => (isTouch ? TOUCH : MOUSE)[step]

export const farewellText = (isTouch: boolean): string =>
  `That’s all of it. ${isTouch ? 'Tap' : 'Press'} ? to see it again.`

/** Что о туре услышит посетитель с программой чтения с экрана; `null` — тур молчит. */
export const spokenTour = (tour: TourStore, isTouch: boolean, isList: boolean): string | null => {
  if (tour.phase === TOUR_PHASE.farewell) return farewellText(isTouch)
  if (!tour.isOn) return null

  // Список виден целиком и сам не листается: называем первый несделанный шаг
  const step = isList ? tour.nextStep : tour.step
  if (step === null) return 'All steps are done.'
  const { title, hint } = stepText(step, isTouch)
  return `Step ${tour.steps.indexOf(step) + 1} of ${tour.steps.length}. ${title}. ${hint}`
}
