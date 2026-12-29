import { observer } from 'mobx-react-lite'
import { useRef } from 'react'
import type { ReactNode } from 'react'

import { BUTTON_STYLE } from '#src/components/admin/styles'
import type { EditorStore } from '#src/stores/admin/editor'
import { MODEL_CONTENT_TYPE } from '@maskshowroom/contracts/constants'

import { describeReport } from './report-items'
import type { ReportItem, ReportKind } from './report-items'

const KINDS: Record<ReportKind, { label: string; sign: string; style: string }> = {
  good: { label: 'All good', sign: '✓', style: 'border-green-700 text-green-800' },
  fixed: { label: 'Fixed by us', sign: '↻', style: 'border-blue-700 text-blue-800' },
  action: { label: 'Needs you', sign: '!', style: 'border-red-700 text-red-800' },
}

/** Что показала проверка загруженной маски. У старой модели отчёта нет, и блок не виден. */
export const MaskReport = observer(function MaskReport({ editor }: { editor: EditorStore }) {
  const report = editor.upload.isActive ? null : editor.model?.report
  const items = report ? describeReport(report) : []

  return (
    <div className={items.length > 0 ? 'flex flex-col gap-3' : 'sr-only'}>
      {/* Место для объявления есть всегда: появись оно вместе с текстом, программа чтения с экрана промолчала бы */}
      <p role="status" className="sr-only">
        {items.length > 0 && summarize(items)}
      </p>
      {items.length > 0 && (
        <>
          <h2 className="text-lg font-semibold">Mask check</h2>
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <ReportRow key={item.title} item={item}>
                {item.kind === 'action' && <HeavyMaskChoice key={editor.model?.id} editor={editor} />}
              </ReportRow>
            ))}
          </ul>
        </>
      )}
    </div>
  )
})

const ReportRow = ({ item: { kind, title, text }, children }: { item: ReportItem; children: ReactNode }) => {
  const { label, sign, style } = KINDS[kind]
  return (
    <li className={`flex flex-col gap-1 border-l-4 pl-3 text-sm ${style}`}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 font-medium">
        <span className="text-gray-900">{title}</span>
        <span>
          <span aria-hidden="true">{sign}</span> {label}
        </span>
      </p>
      <p className="text-gray-700">{text}</p>
      {children}
    </li>
  )
}

/** Маска тяжела для телефона: загрузить исправленный файл или оставить этот. Сохранить шоурум можно и без ответа. */
const HeavyMaskChoice = observer(function HeavyMaskChoice({ editor }: { editor: EditorStore }) {
  const input = useRef<HTMLInputElement>(null)
  const note = useRef<HTMLParagraphElement>(null)

  return (
    <div className="mt-1 flex flex-col items-start gap-2">
      <input
        ref={input}
        type="file"
        hidden
        accept={`.glb,${MODEL_CONTENT_TYPE}`}
        onChange={({ target }) => {
          const file = target.files?.[0]
          // Иначе повторный выбор того же файла браузер не заметит
          target.value = ''
          if (file) void editor.chooseFile(file)
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => input.current?.click()} className={BUTTON_STYLE.secondary}>
          Upload another file
        </button>
        {!editor.isModelKept && (
          <button
            type="button"
            onClick={() => {
              editor.keepModel()
              // Кнопка исчезает вместе с фокусом
              note.current?.focus()
            }}
            className={BUTTON_STYLE.secondary}
          >
            Keep this file
          </button>
        )}
      </div>
      <p ref={note} tabIndex={-1} className="text-gray-700 outline-none">
        {editor.isModelKept ? 'You kept this file.' : 'You can save the showroom either way.'}
      </p>
    </div>
  )
})

const summarize = (items: ReportItem[]): string => {
  const counts = Object.entries(KINDS)
    .map(([kind, { label }]) => ({ label, count: items.filter((item) => item.kind === kind).length }))
    .filter(({ count }) => count > 0)
  return `The mask is checked. ${counts.map(({ label, count }) => `${label}: ${count}`).join('. ')}.`
}
