import { ContainerModule } from 'inversify'

import { MaskController } from '#src/controllers/mask'
import { GlbLoader } from '#src/engine/glb-loader'
import { StageHost } from '#src/engine/stage-host'
import { Ticker } from '#src/engine/ticker'
import { TOKENS } from '#src/tokens'
import { MaskView } from '#src/views/mask'

import { ShowroomScene } from './showroom'

/** Привязки сцены. Отдельный модуль, чтобы вся сцена вместе с three.js грузилась после списка масок. */
export const stageModule = new ContainerModule(({ bind }) => {
  bind(TOKENS.ticker).to(Ticker)
  bind(TOKENS.glbLoader).to(GlbLoader)
  bind(TOKENS.maskView).to(MaskView)
  bind(TOKENS.maskController).to(MaskController)
  bind(TOKENS.stageScene).to(ShowroomScene)
  bind(TOKENS.stageHost).to(StageHost)
})
