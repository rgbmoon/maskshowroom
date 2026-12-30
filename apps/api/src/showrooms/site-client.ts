import type { LoginRequest } from '@maskshowroom/contracts/auth'
import { apiErrorSchema } from '@maskshowroom/contracts/errors'
import { importedModelSchema } from '@maskshowroom/contracts/models'
import type { ImportedModel, ImportModelRequest, MaskFileParams } from '@maskshowroom/contracts/models'
import { adminShowroomListSchema, adminShowroomSchema } from '@maskshowroom/contracts/showrooms'
import type { AdminShowroom, AdminShowroomList, PutShowroomRequest } from '@maskshowroom/contracts/showrooms'

/** Входит на другой сайт администратором и передаёт ему готовые маски. Любой отказ сайта — ошибка с его объяснением. */
export class SiteClient {
  private readonly origin: string
  private cookie: string | undefined

  /** `origin` — адрес сайта без пути: `https://example.com`. */
  constructor(origin: string) {
    this.origin = origin
  }

  async login(credentials: LoginRequest): Promise<void> {
    const response = await this.request('POST', '/auth/login', credentials)

    this.cookie = response.headers.getSetCookie().join('').split(';')[0]
    if (!this.cookie) throw new Error('The site did not start a session')
  }

  async logout(): Promise<void> {
    await this.request('POST', '/auth/logout')
    this.cookie = undefined
  }

  async listShowrooms(): Promise<AdminShowroomList> {
    return adminShowroomListSchema.parse(await (await this.request('GET', '/admin/showrooms')).json())
  }

  async importModel(model: ImportModelRequest): Promise<ImportedModel> {
    return importedModelSchema.parse(await (await this.request('PUT', '/admin/models/import', model)).json())
  }

  async sendFile({ kind, sha256 }: MaskFileParams, file: Uint8Array): Promise<void> {
    await this.request('PUT', `/admin/models/files/${kind}/${sha256}`, file)
  }

  async putShowroom(id: string, showroom: PutShowroomRequest): Promise<AdminShowroom> {
    return adminShowroomSchema.parse(await (await this.request('PUT', `/admin/showrooms/${id}`, showroom)).json())
  }

  private async request(method: string, path: string, body?: object): Promise<Response> {
    const isFile = body instanceof Uint8Array
    const response = await fetch(`${this.origin}/api${path}`, {
      method,
      headers: {
        // Сервер принимает изменения только со своих страниц
        Origin: this.origin,
        ...(this.cookie === undefined ? {} : { Cookie: this.cookie }),
        ...(body === undefined ? {} : { 'Content-Type': isFile ? 'application/octet-stream' : 'application/json' }),
      },
      body: isFile ? new Uint8Array(body) : body && JSON.stringify(body),
      // Пароль и маски не уходят туда, куда адрес перенаправит
      redirect: 'error',
    })

    if (!response.ok) throw new Error(await this.explain(response))

    return response
  }

  private async explain(response: Response): Promise<string> {
    const error = apiErrorSchema.safeParse(await response.json().catch(() => undefined))

    if (!error.success) return `The site answered ${response.status}`
    if (error.data.code === 'not_found') return 'The site cannot receive masks yet: update the site first'

    return error.data.message
  }
}
