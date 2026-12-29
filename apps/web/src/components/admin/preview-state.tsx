import { observer } from 'mobx-react-lite'

import type { EditorStore } from '#src/stores/admin/editor'
import { MASK_STATUS, STAGE_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'

import { FailureNotice } from './failure-notice.tsx'

/** Что происходит на сцене рядом с формой. */
export const PreviewState = observer(function PreviewState({ editor, mask }: { editor: EditorStore; mask: MaskStore }) {
  const content = describe(editor, mask)
  return content && <div className="pointer-events-auto rounded-md bg-white/90 p-4 text-sm shadow">{content}</div>
})

const describe = (editor: EditorStore, mask: MaskStore) => {
  if (mask.stage === STAGE_STATUS.unsupported) {
    return <FailureNotice text="No 3D preview: this browser does not support WebGL 2 or has it turned off." />
  }
  if (mask.stage === STAGE_STATUS.failed) {
    return <FailureNotice text="Could not start the 3D preview. Save your work and reload the page." />
  }
  if (!editor.model) return <p>The mask will appear here.</p>

  switch (mask.status) {
    case MASK_STATUS.loading:
      return (
        <>
          <p role="status">Loading the preview…</p>
          <progress aria-label="Preview loading" value={mask.progress} className="mt-2 w-full" />
        </>
      )
    case MASK_STATUS.error:
      return (
        <FailureNotice
          text="Could not load the preview. Try again or upload the file again."
          onRetry={() => void editor.retryPreview()}
        />
      )
    case MASK_STATUS.idle:
    case MASK_STATUS.ready:
      return null
  }
}
