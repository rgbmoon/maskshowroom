import { ContainerModule } from 'inversify'

import { AuthApi } from '#src/api/admin/auth'
import { AdminModelsApi } from '#src/api/admin/models'
import { AdminShowroomsApi } from '#src/api/admin/showrooms'
import { XhrFileSender } from '#src/api/admin/xhr-file-sender'
import { TOKENS } from '#src/tokens'

import { EditorStore } from './editor'
import { ModelUploadStore } from './model-upload'
import { PicturesStore } from './pictures'
import { SessionStore } from './session'
import { ShowroomListStore } from './showroom-list'

/** Привязки админ-панели. Отдельный модуль, чтобы посетитель каталога её не скачивал. */
export const adminModule = new ContainerModule(({ bind }) => {
  bind(TOKENS.fileSender).to(XhrFileSender)
  bind(TOKENS.authApi).to(AuthApi)
  bind(TOKENS.adminShowroomsApi).to(AdminShowroomsApi)
  bind(TOKENS.adminModelsApi).to(AdminModelsApi)
  bind(TOKENS.sessionStore).to(SessionStore)
  bind(TOKENS.showroomListStore).to(ShowroomListStore)
  bind(TOKENS.modelUploadStore).to(ModelUploadStore)
  bind(TOKENS.picturesStore).to(PicturesStore)
  bind(TOKENS.editorStore).to(EditorStore)
})
