import { observer } from 'mobx-react-lite'

import type { EditorStore } from '#src/stores/admin/editor'

import { BUTTON_STYLE } from './styles'

const PICTURE_STYLE = 'size-20 rounded-md border border-gray-300 object-contain'

/** Картинки сохранённой маски на сайте и просьба переснять их. */
export const PicturesField = observer(function PicturesField({ editor }: { editor: EditorStore }) {
  if (editor.id === null) return null

  const { previewUrl, cutoutUrl } = editor.pictureUrls
  const urls = [previewUrl, cutoutUrl].filter((url) => url !== null)
  return (
    <section aria-label="Pictures" className="flex flex-col items-start gap-3">
      <h2 className="text-lg font-semibold">Pictures</h2>
      {urls.length > 0 && (
        <div className="flex gap-3">
          {urls.map((url) => (
            <img key={url} src={url} alt="" className={PICTURE_STYLE} />
          ))}
        </div>
      )}
      <p className="text-sm text-gray-600">
        {urls.length === 2
          ? 'The site shows them in the list of masks. They are taken again when you save a new file or fit.'
          : 'The site has no pictures of this mask yet.'}
      </p>
      <button
        type="button"
        aria-disabled={!editor.canTakePictures}
        onClick={() => {
          if (editor.canTakePictures) void editor.takePictures()
        }}
        className={`${BUTTON_STYLE.secondary} aria-disabled:cursor-default aria-disabled:opacity-60`}
      >
        Take new pictures
      </button>
    </section>
  )
})
