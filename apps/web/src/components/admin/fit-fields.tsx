import { observer } from 'mobx-react-lite'
import { useId } from 'react'

import type { EditorStore } from '#src/stores/admin/editor'
import type { FitKey } from '#src/stores/admin/types'
import { readFitValue } from '#src/stores/admin/utils'
import { maskFitSchema } from '@maskshowroom/contracts/models'

import { BUTTON_STYLE, ERROR_STYLE } from './styles'

type Range = { min: number; max: number }
type FieldKind = { slider: Range & { step: number }; limits: Range; unit: string }

const rangeOf = ({ minValue, maxValue }: { minValue: number | null; maxValue: number | null }): Range => ({
  min: minValue ?? -Infinity,
  max: maxValue ?? Infinity,
})

const { scale, offset, rotation } = maskFitSchema.shape

// Ползунок покрывает обычные поправки, число рядом — всё, что разрешает контракт
const SCALE: FieldKind = { slider: { min: 0.7, max: 1.4, step: 0.01 }, limits: rangeOf(scale), unit: '×' }
const OFFSET: FieldKind = { slider: { min: -60, max: 60, step: 1 }, limits: rangeOf(offset.def.items[0]), unit: 'mm' }
const ROTATION: FieldKind = {
  slider: { min: -180, max: 180, step: 1 },
  limits: rangeOf(rotation.def.items[0]),
  unit: '°',
}

const GROUPS: { legend: string; kind: FieldKind; fields: { key: FitKey; label: string }[] }[] = [
  { legend: 'Size', kind: SCALE, fields: [{ key: 'scale', label: 'Scale' }] },
  {
    legend: 'Position',
    kind: OFFSET,
    fields: [
      { key: 'offsetX', label: 'Left – right' },
      { key: 'offsetY', label: 'Down – up' },
      { key: 'offsetZ', label: 'Back – forward' },
    ],
  },
  {
    legend: 'Rotation',
    kind: ROTATION,
    fields: [
      { key: 'rotationX', label: 'Nod' },
      { key: 'rotationY', label: 'Turn' },
      { key: 'rotationZ', label: 'Tilt' },
    ],
  },
]

/** Поправки к посадке маски на лицо: ползунок и число для каждой. */
export const FitFields = ({ editor }: { editor: EditorStore }) => (
  <section aria-labelledby="fit-title" className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="fit-title" className="text-lg font-semibold">
        Fit on the face
      </h2>
      <button type="button" onClick={() => editor.resetFit()} className={BUTTON_STYLE.secondary}>
        Reset the fit
      </button>
    </div>
    {GROUPS.map(({ legend, kind, fields }) => (
      <fieldset key={legend} className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">{legend}</legend>
        {fields.map(({ key, label }) => (
          <FitRow key={key} editor={editor} fitKey={key} label={label} kind={kind} />
        ))}
      </fieldset>
    ))}
  </section>
)

type FitRowProps = { editor: EditorStore; fitKey: FitKey; label: string; kind: FieldKind }

const FitRow = observer(function FitRow({ editor, fitKey, label, kind: { slider, limits, unit } }: FitRowProps) {
  const id = useId()
  const value = readFitValue(editor.fit, fitKey)
  const draft = editor.fitDrafts.get(fitKey)
  const isWrong = draft !== undefined

  return (
    <div>
      <div className="grid grid-cols-[1fr_5.5rem_1.5rem] items-center gap-x-3">
        <label htmlFor={id} className="col-span-3 text-sm">
          {label}
        </label>
        <input
          id={id}
          type="range"
          {...slider}
          value={value}
          aria-valuetext={`${value} ${unit}`}
          onChange={({ target }) => editor.setFitValue(fitKey, target.value)}
          className="h-10 w-full min-w-0 accent-blue-700"
        />
        <input
          type="number"
          aria-label={`${label}, exact value`}
          {...limits}
          step="any"
          value={draft ?? value}
          aria-invalid={isWrong}
          aria-describedby={isWrong ? `${id}-error` : undefined}
          onChange={({ target }) => editor.setFitValue(fitKey, target.value)}
          className="min-h-10 w-full min-w-0 rounded-md border border-gray-400 px-2 text-right text-base tabular-nums focus:outline-2 focus:outline-blue-700 aria-invalid:border-red-700"
        />
        <span aria-hidden="true" className="text-sm text-gray-600">
          {unit}
        </span>
      </div>
      {isWrong && (
        <p id={`${id}-error`} role="alert" className={ERROR_STYLE}>
          Enter a number from {limits.min} to {limits.max}.
        </p>
      )}
    </div>
  )
})
