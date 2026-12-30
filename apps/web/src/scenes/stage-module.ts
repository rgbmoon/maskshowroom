import { ContainerModule } from 'inversify'

import { CameraController } from '#src/controllers/camera'
import { FigureController } from '#src/controllers/figure'
import { MaskController } from '#src/controllers/mask'
import { RoomController } from '#src/controllers/room'
import { SnapshotController } from '#src/controllers/snapshot'
import { WaveController } from '#src/controllers/wave'
import { WordController } from '#src/controllers/word'
import { GlbLoader } from '#src/engine/glb-loader'
import { Rehearsal } from '#src/engine/rehearsal'
import { StageGestures } from '#src/engine/stage-gestures'
import { StageHost } from '#src/engine/stage-host'
import { StageQuality } from '#src/engine/stage-quality'
import { Ticker } from '#src/engine/ticker'
import { TOKENS } from '#src/tokens'
import { FigureView } from '#src/views/figure'
import { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'
import { Typesetter } from '#src/views/typesetter'
import { WaveView } from '#src/views/wave'
import { WordView } from '#src/views/word'

import { ShowroomScene } from './showroom'

/** Привязки сцены. Отдельный модуль, чтобы вся сцена вместе с three.js грузилась после списка масок. */
export const stageModule = new ContainerModule(({ bind }) => {
  bind(TOKENS.ticker).to(Ticker)
  bind(TOKENS.stageGestures).to(StageGestures)
  bind(TOKENS.glbLoader).to(GlbLoader)
  bind(TOKENS.maskView).to(MaskView)
  bind(TOKENS.maskController).to(MaskController)
  bind(TOKENS.figureView).to(FigureView)
  bind(TOKENS.figureController).to(FigureController)
  bind(TOKENS.roomView).to(RoomView)
  bind(TOKENS.lightView).to(LightView)
  bind(TOKENS.roomController).to(RoomController)
  bind(TOKENS.cameraController).to(CameraController)
  bind(TOKENS.snapshotController).to(SnapshotController)
  bind(TOKENS.waveView).to(WaveView)
  bind(TOKENS.waveController).to(WaveController)
  bind(TOKENS.typesetter).to(Typesetter)
  bind(TOKENS.wordView).to(WordView)
  bind(TOKENS.wordController).to(WordController)
  bind(TOKENS.stageScene).to(ShowroomScene)
  bind(TOKENS.stageQuality).to(StageQuality)
  bind(TOKENS.stageHost).to(StageHost)

  // Проверка качества руками. В сборке для сайта условие ложно, и вместе с ним исчезает сам класс
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(window.location.search)
    if (query.has('level') || query.has('phone')) bind(TOKENS.qualityRehearsal).toConstantValue(new Rehearsal(query))
  }
})
