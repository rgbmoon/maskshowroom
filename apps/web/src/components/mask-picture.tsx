import { useState } from 'react'

import { Eyes } from './eyes.tsx'

type MaskPictureProps = {
  /** `null`, пока снимка нет. */
  url: string | null
  isLazy?: boolean
  imageClassName: string
  blankClassName: string
}

/** Снимок маски. Нет снимка или он не загрузился — две прорези. Название рядом, поэтому картинка декоративная. */
export const MaskPicture = ({ url, isLazy = false, imageClassName, blankClassName }: MaskPictureProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  return url === null || url === failedUrl ? (
    <span className={blankClassName}>
      <Eyes />
    </span>
  ) : (
    <img
      src={url}
      alt=""
      loading={isLazy ? 'lazy' : 'eager'}
      decoding="async"
      draggable={false}
      onError={() => setFailedUrl(url)}
      className={imageClassName}
    />
  )
}
