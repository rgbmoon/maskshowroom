import type { Page, Request, Route } from '@playwright/test'

import { loginRequestSchema } from '@maskshowroom/contracts/auth'
import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import type { ApiError, ErrorCode } from '@maskshowroom/contracts/errors'
import { SESSION_USER_FIXTURE } from '@maskshowroom/contracts/fixtures/auth'
import { UNAUTHORIZED_FIXTURE } from '@maskshowroom/contracts/fixtures/errors'
import { MODEL_LINK_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { ModelReport, UploadedModel } from '@maskshowroom/contracts/models'
import { createShowroomRequestSchema, updateShowroomRequestSchema } from '@maskshowroom/contracts/showrooms'
import type { AdminShowroom } from '@maskshowroom/contracts/showrooms'

import { installFrameClock } from './frame-clock'
import type { Mask } from './masks'

export const PASSWORD = 'correct horse'

const ROOM_COLOR = '#d27c4a'
const CHANGED_AT = '2026-01-11T12:00:00.000Z'

/** Чем обработка дополнила модель: лёгкой версией и отчётом. У старых моделей нет ни того, ни другого. */
type Extras = { light?: Mask; report?: ModelReport }

/** Какую из картинок маски прислали. */
export type PictureKind = 'preview' | 'cutout'

const PICTURE_PATH = /^PUT \/api\/admin\/models\/([^/]+)\/(preview|cutout)$/

type Answer = { status: number; json?: unknown; body?: string }

export const refusal = (status: number, code: ErrorCode, message = 'Refused'): Answer => {
  const json: ApiError = { code, message }
  return { status, json }
}

/** Подставной API панели: помнит шоурумы и сессию, тела запросов проверяет схемами контрактов. */
export class AdminApi {
  isSignedIn = false
  readonly showrooms: AdminShowroom[] = []
  /** Все запросы к API, `МЕТОД путь`. */
  readonly requests: string[] = []
  /** Ответы вместо обычных, по ключу `МЕТОД путь`; `null` обрывает связь. */
  readonly overrides = new Map<string, Answer | null>()
  /** Картинки, которые прислала панель, по адресу на сайте. */
  readonly pictures = new Map<string, Buffer>()
  private readonly pictureUrls = new Map<string, Partial<Record<`${PictureKind}Url`, string>>>()
  private readonly models = new Map<string, Mask>()
  private readonly extras = new Map<string, Extras>()
  private uploading: Mask | null = null
  private links = 0

  /** Какую модель «обработает» сервер при следующей загрузке. */
  expectUpload(mask: Mask, extras: Extras = {}): void {
    this.uploading = mask
    this.extras.set(mask.id, extras)
  }

  /** Заводит шоурум с этой маской. */
  add(mask: Mask, title = mask.title, extras = this.extras.get(mask.id)): AdminShowroom {
    this.extras.set(mask.id, extras ?? {})
    const { id, model, lightModel, report } = this.store(mask)
    const showroom: AdminShowroom = {
      id: `${String(this.showrooms.length + 1).repeat(8)}-5555-4555-8555-555555555555`,
      title,
      previewUrl: null,
      cutoutUrl: null,
      ...this.pictureUrls.get(id),
      roomColor: ROOM_COLOR,
      modelId: id,
      createdAt: CHANGED_AT,
      updatedAt: CHANGED_AT,
      model,
      lightModel,
      report,
      fit: DEFAULT_MASK_FIT,
    }
    this.showrooms.unshift(showroom)
    return showroom
  }

  /** Модель такой, какой её вернула бы загрузка. */
  store(mask: Mask): UploadedModel {
    const { light, report = null } = this.extras.get(mask.id) ?? {}
    this.models.set(mask.id, mask)
    if (light) this.models.set(light.id, light)
    return { id: mask.id, roomColor: ROOM_COLOR, report, ...this.createLinks(mask) }
  }

  async install(page: Page, { exceptUpload = false } = {}): Promise<void> {
    await installFrameClock(page)
    await page.route(
      ({ pathname }) => pathname.startsWith('/api/') && !(exceptUpload && pathname === '/api/admin/models'),
      (route) => this.handle(route)
    )
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const key = `${request.method()} ${pathname}`
    this.requests.push(key)

    const override = this.overrides.get(key)
    if (override === null) return route.abort('connectionreset')
    if (override) return route.fulfill(override)

    if (pathname.startsWith('/api/models/')) {
      const mask = this.models.get(pathname.split('/')[3])
      return mask
        ? route.fulfill({ contentType: 'model/gltf-binary', body: mask.glb })
        : route.fulfill(refusal(404, 'not_found'))
    }
    const picture = this.pictures.get(pathname)
    if (picture) return route.fulfill({ body: picture })
    return route.fulfill(this.answer(key, request))
  }

  private answer(key: string, request: Request): Answer {
    if (key === 'POST /api/auth/login') {
      const { login, password } = loginRequestSchema.parse(request.postDataJSON())
      if (login !== SESSION_USER_FIXTURE.login || password !== PASSWORD) return refusal(401, 'invalid_credentials')
      this.isSignedIn = true
      return { status: 200, json: SESSION_USER_FIXTURE }
    }
    if (key === 'GET /api/showrooms') return { status: 200, json: { items: this.showrooms } }
    if (!this.isSignedIn) return { status: 401, json: UNAUTHORIZED_FIXTURE }

    if (key === 'GET /api/auth/me') return { status: 200, json: SESSION_USER_FIXTURE }
    if (key === 'POST /api/auth/logout') {
      this.isSignedIn = false
      return { status: 204 }
    }
    if (key === 'POST /api/admin/models') {
      if (!this.uploading) throw new Error('Unexpected upload')
      return { status: 201, json: this.store(this.uploading) }
    }
    const [, modelId, kind] = PICTURE_PATH.exec(key) ?? []
    if (modelId) return this.setPicture(modelId, kind as PictureKind, request)
    if (key === 'GET /api/admin/showrooms') return { status: 200, json: { items: this.showrooms } }
    if (key === 'POST /api/admin/showrooms') return this.create(request)
    return this.answerOne(request)
  }

  private create(request: Request): Answer {
    const { title, modelId, fit } = createShowroomRequestSchema.parse(request.postDataJSON())
    const showroom = this.add(this.modelOf(modelId), title)
    Object.assign(showroom, fit && { fit })
    return { status: 201, json: showroom }
  }

  private answerOne(request: Request): Answer {
    const index = this.showrooms.findIndex(({ id }) => request.url().endsWith(`/api/admin/showrooms/${id}`))
    if (index === -1) return refusal(404, 'not_found')

    const showroom = this.showrooms[index]
    if (request.method() === 'DELETE') {
      this.showrooms.splice(index, 1)
      return { status: 204 }
    }
    if (request.method() === 'PATCH') {
      Object.assign(showroom, updateShowroomRequestSchema.parse(request.postDataJSON()))
      Object.assign(showroom, { previewUrl: null, cutoutUrl: null }, this.pictureUrls.get(showroom.modelId))
    }
    return { status: 200, json: { ...showroom, ...this.createLinks(this.modelOf(showroom.modelId)) } }
  }

  /** Картинка принадлежит модели: её видят все шоурумы с ней. Адрес у каждой новой свой. */
  private setPicture(modelId: string, kind: PictureKind, request: Request): Answer {
    const url = `/api/previews/${this.pictures.size + 1}`
    this.pictures.set(url, request.postDataBuffer()!)
    const change = { [`${kind}Url`]: url }
    this.pictureUrls.set(modelId, { ...this.pictureUrls.get(modelId), ...change })
    for (const showroom of this.showrooms) if (showroom.modelId === modelId) Object.assign(showroom, change)
    return { status: 200, json: change }
  }

  private modelOf(id: string): Mask {
    const mask = this.models.get(id)
    if (!mask) throw new Error(`Unknown model ${id}`)
    return mask
  }

  private createLinks(mask: Mask) {
    const light = this.extras.get(mask.id)?.light
    return { model: this.createLink(mask), lightModel: light ? this.createLink(light) : null }
  }

  /** Ссылка каждый раз новая, как у сервера. */
  private createLink({ id, glb }: Mask) {
    this.links += 1
    return { ...MODEL_LINK_FIXTURE, url: `/api/models/${id}?signature=${this.links}`, sizeBytes: glb.length }
  }
}
