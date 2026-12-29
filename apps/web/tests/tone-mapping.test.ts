import { ShaderChunk } from 'three'
import { expect, it } from 'vitest'

import { TONE_MAPPING, TONE_MAPPING_PLACEHOLDER } from '#src/engine/constants'
import { installToneMapping } from '#src/engine/utils'

it('replaces the empty curve of the installed three.js, once', () => {
  const chunks = { tonemapping_pars_fragment: ShaderChunk.tonemapping_pars_fragment }

  installToneMapping(chunks)
  installToneMapping(chunks)

  expect(chunks.tonemapping_pars_fragment.split(TONE_MAPPING)).toHaveLength(2)
  expect(chunks.tonemapping_pars_fragment).not.toContain(TONE_MAPPING_PLACEHOLDER)
})

it('fails loudly when three.js leaves no place for the curve', () => {
  expect(() => installToneMapping({ tonemapping_pars_fragment: 'uniform float toneMappingExposure;' })).toThrow(
    'no CustomToneMapping placeholder'
  )
})
