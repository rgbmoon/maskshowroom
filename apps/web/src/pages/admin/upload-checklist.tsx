import { LIGHT_MAX_TRIANGLES, MODEL_MAX_BYTES, MODEL_TEXTURE_MAX_SIDE } from '@maskshowroom/contracts/constants'

import { formatCount, formatMegabytes } from './utils'

const RULES: { title: string; text: string }[] = [
  {
    title: `One GLB file, up to ${formatMegabytes(MODEL_MAX_BYTES)}`,
    text: 'In your 3D editor choose the export to glTF 2.0 and the GLB format.',
  },
  { title: 'Only the mask itself', text: 'Remove the head, the stand and everything else from the scene.' },
  {
    title: 'No Draco or KTX2 compression',
    text: 'Turn it off in the export settings. We compress the file ourselves.',
  },
  {
    title: `Textures up to ${MODEL_TEXTURE_MAX_SIDE} pixels on a side`,
    text: 'We make larger ones smaller.',
  },
  {
    title: `For phones, up to ${formatCount(LIGHT_MAX_TRIANGLES)} triangles is good`,
    text:
      'Triangles are the tiny pieces the shape is built from. If there are more, we make a lighter copy for phones, ' +
      'and computers still get every detail.',
  },
  {
    title: 'Eye slits you can see through',
    text: 'Make them real holes in the shape or transparent places in the texture, not just black paint.',
  },
  {
    title: 'The author of the mask agrees',
    text: 'They are happy to have it shown here and know that a model shown in a browser can be copied.',
  },
]

/** Чего ждём от файла маски. Раскрыт, пока файла нет; потом сворачивается, но остаётся под рукой. */
export const UploadChecklist = ({ isOpen }: { isOpen: boolean }) => (
  <details open={isOpen} className="rounded-md border border-gray-300 bg-gray-50 p-3 text-sm">
    <summary className="cursor-pointer rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-700">
      Before you upload: check the file
    </summary>
    <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
      {RULES.map(({ title, text }) => (
        <li key={title}>
          <span className="font-medium">{title}.</span> <span className="text-gray-600">{text}</span>
        </li>
      ))}
    </ul>
  </details>
)
