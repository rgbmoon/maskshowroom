import { observer } from 'mobx-react-lite'

import { PREVIEW_VERSION } from '#src/stores/admin/constants'
import type { EditorStore } from '#src/stores/admin/editor'

const VERSIONS = [
  { version: PREVIEW_VERSION.desktop, label: 'Desktop' },
  { version: PREVIEW_VERSION.phone, label: 'Phone' },
]

/** Какую маску показать рядом с формой: полную или лёгкую для телефона. Без лёгкой выбирать не из чего. */
export const VersionSwitch = observer(function VersionSwitch({ editor }: { editor: EditorStore }) {
  if (!editor.model?.lightModel) return null

  return (
    <fieldset className="pointer-events-auto flex rounded-md bg-white p-1 text-sm shadow">
      <legend className="sr-only">Preview the mask as on</legend>
      {VERSIONS.map(({ version, label }) => (
        <label
          key={version}
          className="flex min-h-10 cursor-pointer items-center rounded-sm px-4 font-medium has-checked:bg-blue-700 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-700"
        >
          <input
            type="radio"
            name="preview-version"
            checked={editor.previewVersion === version}
            onChange={() => editor.showVersion(version)}
            className="sr-only"
          />
          {label}
        </label>
      ))}
    </fieldset>
  )
})
