import type { MaskFit, ModelLink, ModelReport, UploadedCutout, UploadedModel, UploadedPreview } from '#src/models'
import type { AdminShowroom, AdminShowroomList, Showroom, ShowroomList } from '#src/showrooms'

const CREATED_AT = '2026-01-10T12:00:00.000Z'
const UPDATED_AT = '2026-01-11T12:00:00.000Z'

const PREVIEW_URL = `/api/previews/${'a'.repeat(64)}`
const CUTOUT_URL = `/api/previews/${'d'.repeat(64)}`

export const MASK_FIT_FIXTURE: MaskFit = { scale: 1.2, offset: [0, 35, -4.5], rotation: [0, 180, 0] }

/** Срок далеко впереди: тест не зависит от часов. */
export const MODEL_LINK_FIXTURE: ModelLink = {
  url: `/api/models/${'b'.repeat(64)}?expires=4102444800&signature=${'c'.repeat(43)}`,
  expiresAt: '2100-01-01T00:00:00.000Z',
  sizeBytes: 1_048_576,
}

export const LIGHT_MODEL_LINK_FIXTURE: ModelLink = {
  url: `/api/models/${'e'.repeat(64)}?expires=4102444800&signature=${'f'.repeat(43)}`,
  expiresAt: '2100-01-01T00:00:00.000Z',
  sizeBytes: 262_144,
}

/** Тяжёлая маска, для которой сервер сделал лёгкую версию. */
export const MODEL_REPORT_FIXTURE: ModelReport = {
  triangles: 240_000,
  sizeBytes: MODEL_LINK_FIXTURE.sizeBytes,
  textures: { total: 3, resized: 0, maxSide: 4096 },
  light: { status: 'made', triangles: 60_000, sizeBytes: LIGHT_MODEL_LINK_FIXTURE.sizeBytes },
}

/** Вторая маска без миниатюры: каталог обязан показать и такую. */
export const SHOWROOM_LIST_FIXTURE: ShowroomList = {
  items: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Test mask one',
      previewUrl: PREVIEW_URL,
      cutoutUrl: CUTOUT_URL,
      roomColor: '#d27c4a',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Test mask two',
      previewUrl: null,
      cutoutUrl: null,
      roomColor: '#b0aea6',
    },
  ],
}

export const SHOWROOM_FIXTURE: Showroom = {
  ...SHOWROOM_LIST_FIXTURE.items[0],
  model: MODEL_LINK_FIXTURE,
  lightModel: LIGHT_MODEL_LINK_FIXTURE,
  fit: MASK_FIT_FIXTURE,
}

export const ADMIN_SHOWROOM_LIST_FIXTURE: AdminShowroomList = {
  items: SHOWROOM_LIST_FIXTURE.items.map((item, index) => ({
    ...item,
    modelId: `${String(index + 3).repeat(8)}-3333-4333-8333-333333333333`,
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
  })),
}

export const ADMIN_SHOWROOM_FIXTURE: AdminShowroom = {
  ...ADMIN_SHOWROOM_LIST_FIXTURE.items[0],
  model: MODEL_LINK_FIXTURE,
  lightModel: LIGHT_MODEL_LINK_FIXTURE,
  report: MODEL_REPORT_FIXTURE,
  fit: MASK_FIT_FIXTURE,
}

export const UPLOADED_MODEL_FIXTURE: UploadedModel = {
  id: ADMIN_SHOWROOM_FIXTURE.modelId,
  roomColor: ADMIN_SHOWROOM_FIXTURE.roomColor,
  model: MODEL_LINK_FIXTURE,
  lightModel: LIGHT_MODEL_LINK_FIXTURE,
  report: MODEL_REPORT_FIXTURE,
}

export const UPLOADED_PREVIEW_FIXTURE: UploadedPreview = { previewUrl: PREVIEW_URL }

export const UPLOADED_CUTOUT_FIXTURE: UploadedCutout = { cutoutUrl: CUTOUT_URL }
