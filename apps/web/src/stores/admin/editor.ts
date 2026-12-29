import { inject, injectable } from 'inversify'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'

import { createDefaultFit, findTitleProblem, isFitAllowed } from '#src/api/admin/utils'
import type { MaskStore } from '#src/stores/mask'
import type { MaskFit } from '#src/stores/types'
import { TOKENS } from '#src/tokens'

import { LOAD_STATUS, PREVIEW_VERSION } from './constants'
import type { ModelUploadStore } from './model-upload'
import type { PicturesStore } from './pictures'
import type { SessionStore } from './session'
import type {
  EditorProblems,
  EditorSource,
  Failure,
  FitKey,
  LoadStatus,
  ModelProblem,
  PictureUrls,
  PreviewVersion,
  SavedShowroom,
  UploadedModel,
} from './types'
import { isSameFit, toFailure, withFitValue } from './utils'

const NO_PROBLEMS: EditorProblems = { title: null, model: null }
const NO_PICTURES: PictureUrls = { previewUrl: null, cutoutUrl: null }

/**
 * Форма шоурума, одна на создание и правку. Несохранённое переживает закрытие формы и повторный вход: забывают его только
 * `discard` и открытие другого шоурума.
 */
@injectable()
export class EditorStore {
  /** Что правим; `null` — новый шоурум, `undefined` — форму ещё не открывали. */
  @observable id: string | null | undefined = undefined
  /** Под каким адресом открыли форму: у нового шоурума `id` появляется раньше, чем меняется адрес. */
  @observable openedId: string | null | undefined = undefined
  @observable isOpen = false
  @observable status: LoadStatus = LOAD_STATUS.loading
  @observable.ref loadFailure: Failure | null = null

  @observable title = ''
  @observable.ref fit: MaskFit = createDefaultFit()
  @observable.ref model: UploadedModel | null = null
  /** Текст числовых полей, из которого не вышло допустимого числа. Маска остаётся с прежним. */
  @observable.shallow readonly fitDrafts = new Map<FitKey, string>()

  @observable.ref problems: EditorProblems = NO_PROBLEMS
  /** Сколько раз форму не дали сохранить её поля: по этому числу интерфейс переводит фокус. */
  @observable refusals = 0
  @observable isSaving = false
  @observable isSaved = false
  @observable.ref saveFailure: Failure | null = null
  /** Картинки сохранённой маски на сайте. */
  @observable.ref pictureUrls: PictureUrls = NO_PICTURES

  /** Какую версию маски просили показать. Без лёгкой версии на экране всегда полная: см. `previewVersion`. */
  @observable private keptModelId: string | null = null
  @observable private wantedVersion: PreviewVersion

  readonly upload: ModelUploadStore
  readonly pictures: PicturesStore

  @observable.ref private saved: { title: string; fit: MaskFit; modelId: string | null } = createBlank()
  private readonly source: EditorSource
  private readonly session: Pick<SessionStore, 'notice'>
  private readonly mask: Pick<MaskStore, 'preview' | 'setFit' | 'clear'>
  private readonly defaultVersion: PreviewVersion
  private request: AbortController | null = null
  private linkRequest: AbortController | null = null
  /** Маску сохранили с другой моделью или посадкой, а картинки ещё прежние. */
  private arePicturesStale = false

  constructor(
    @inject(TOKENS.adminShowroomsApi) source: EditorSource,
    @inject(TOKENS.modelUploadStore) upload: ModelUploadStore,
    @inject(TOKENS.picturesStore) pictures: PicturesStore,
    @inject(TOKENS.sessionStore) session: Pick<SessionStore, 'notice'>,
    @inject(TOKENS.maskStore) mask: Pick<MaskStore, 'preview' | 'setFit' | 'clear'>,
    @inject(TOKENS.isTouchDevice) isTouchDevice: boolean = false
  ) {
    this.source = source
    this.upload = upload
    this.pictures = pictures
    this.session = session
    this.mask = mask
    // Панель открывают и с телефона: полная версия в миллион треугольников ему не по силам
    this.defaultVersion = isTouchDevice ? PREVIEW_VERSION.phone : PREVIEW_VERSION.desktop
    this.wantedVersion = this.defaultVersion
    makeObservable(this)
  }

  /** Уйти сейчас — значит что-то потерять. */
  @computed
  get hasUnsaved(): boolean {
    return this.isDirty || this.isSaving || this.upload.isActive
  }

  /** Модель решили оставить, хотя для телефона она тяжела. Сохранённую оставили раньше. */
  @computed
  get isModelKept(): boolean {
    return this.model !== null && (this.model.id === this.keptModelId || this.model.id === this.saved.modelId)
  }

  /** Снимать можно только то, что уже сохранено: у новой модели картинок на сайте быть не должно. */
  @computed
  get canTakePictures(): boolean {
    return this.model !== null && this.model.id === this.saved.modelId && !this.isSaving && !this.pictures.isActive
  }

  /** Какая версия маски на сцене. */
  @computed
  get previewVersion(): PreviewVersion {
    return this.model?.lightModel ? this.wantedVersion : PREVIEW_VERSION.desktop
  }

  @computed
  private get isDirty(): boolean {
    return (
      this.title !== this.saved.title ||
      (this.model?.id ?? null) !== this.saved.modelId ||
      this.fitDrafts.size > 0 ||
      !isSameFit(this.fit, this.saved.fit)
    )
  }

  /**
   * Открывает форму. Несохранённая правка того же шоурума продолжается с того же места. Если форма уже открыта, меняется
   * только её адрес: так только что созданный шоурум не загружается второй раз.
   */
  @action
  async open(id: string | null): Promise<void> {
    this.openedId = id
    if (this.isOpen && id === this.id) return

    this.isOpen = true
    if (id === this.id && this.hasUnsaved) {
      this.saveFailure = null
      this.showPreview()
      return
    }

    this.discard()
    this.id = id
    if (id === null) this.status = LOAD_STATUS.ready
    else await this.load(id)
  }

  /** Загружает шоурум заново после ошибки. */
  async reload(): Promise<void> {
    if (this.id) await this.load(this.id)
  }

  /** Форма ушла с экрана: запросы отменяются, маска убирается, введённое остаётся. */
  @action
  close(): void {
    this.isOpen = false
    this.isSaving = false
    this.abortRequests()
    this.upload.cancel()
    this.pictures.reset()
    this.mask.clear()
  }

  /** Забывает всё введённое. */
  @action
  discard(): void {
    this.abortRequests()
    this.upload.reset()
    this.pictures.reset()
    this.pictureUrls = NO_PICTURES
    this.arePicturesStale = false
    this.mask.clear()
    this.id = undefined
    this.status = LOAD_STATUS.loading
    this.loadFailure = null
    this.model = null
    this.keptModelId = null
    this.wantedVersion = this.defaultVersion
    this.fitDrafts.clear()
    this.problems = NO_PROBLEMS
    this.isSaving = false
    this.isSaved = false
    this.saveFailure = null
    this.saved = createBlank()
    this.title = this.saved.title
    this.fit = this.saved.fit
  }

  @action
  setTitle(title: string): void {
    this.title = title
    this.isSaved = false
    this.problems = { ...this.problems, title: null }
  }

  /** Загружает файл модели и сразу показывает её на сцене. Посадка остаётся прежней. */
  async chooseFile(file: File): Promise<void> {
    this.clearModelProblem()
    this.takeModel(await this.upload.start(file))
  }

  async retryUpload(): Promise<void> {
    this.clearModelProblem()
    this.takeModel(await this.upload.retry())
  }

  /** Принимает текст поля. Негодный остаётся в поле до исправления, маска его не видит. */
  @action
  setFitValue(key: FitKey, text: string): void {
    this.isSaved = false
    const fit = withFitValue(this.fit, key, text.trim() === '' ? NaN : Number(text))
    if (!isFitAllowed(fit)) {
      this.fitDrafts.set(key, text)
      return
    }

    this.fitDrafts.delete(key)
    this.applyFit(fit)
  }

  @action
  resetFit(): void {
    this.isSaved = false
    this.fitDrafts.clear()
    this.applyFit(createDefaultFit())
  }

  /** Оставляет модель, которую не вышло облегчить для телефона. */
  @action
  keepModel(): void {
    this.keptModelId = this.model?.id ?? null
  }

  /** Показывает другую версию той же маски; посадка и поворот вида остаются. */
  @action
  showVersion(version: PreviewVersion): void {
    if (version === this.previewVersion) return
    this.wantedVersion = version
    this.showPreview()
  }

  /** Показывает модель заново. У сохранённой сначала берёт новую ссылку: срок прежней мог истечь. */
  async retryPreview(): Promise<void> {
    const { id, model } = this
    if (id && model && model.id === this.saved.modelId) {
      this.linkRequest?.abort()
      const request = new AbortController()
      this.linkRequest = request
      try {
        const showroom = await this.source.get(id, request.signal)
        if (request.signal.aborted) return
        if (this.model === model && showroom.modelId === model.id) {
          runInAction(() => {
            this.model = modelOf(showroom)
          })
        }
      } catch (error) {
        if (request.signal.aborted) return
        // Отказ самой ссылки не важен: ниже пробуем прежнюю, и ошибку покажет сцена
        this.session.notice(toFailure(error))
      }
    }
    if (this.isOpen) this.showPreview()
  }

  /** Сохраняет форму. `null` — не сохранено, причина в `problems`, `fitDrafts` или `saveFailure`. */
  @action
  async save(): Promise<SavedShowroom | null> {
    const { id, title, fit, model } = this
    if (this.isSaving || this.status !== LOAD_STATUS.ready || id === undefined) return null

    this.isSaved = false
    this.saveFailure = null
    this.problems = { title: findTitleProblem(title), model: this.findModelProblem() }
    if (!model || this.problems.title || this.problems.model || this.fitDrafts.size > 0) {
      this.refusals += 1
      return null
    }

    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.isSaving = true
    try {
      const body = { title, modelId: model.id, fit }
      const showroom = await (id === null
        ? this.source.create(body, request.signal)
        : this.source.update(id, body, request.signal))
      if (request.signal.aborted) return null
      this.applySaved(showroom, title)
      return showroom
    } catch (error) {
      if (request.signal.aborted) return null
      this.refuse(toFailure(error))
      return null
    }
  }

  /**
   * Переснимает картинки, если после сохранения прежние не подходят маске. Сохранение их не ждёт и от них не зависит.
   * `false` — картинки на сайте не те, что нужно, причина в `pictures.problem`.
   */
  async updatePictures(): Promise<boolean> {
    if (this.arePicturesStale) await this.takePictures()
    return !this.arePicturesStale
  }

  /** Снимает сохранённую маску: посадка берётся с сайта, а не из формы. */
  async takePictures(): Promise<void> {
    const { model } = this
    if (!model || model.id !== this.saved.modelId) return

    this.arePicturesStale = true
    this.applyPictures(
      await this.pictures.take(model.id, { model: model.model, roomColor: model.roomColor, fit: this.saved.fit })
    )
  }

  /** Повторяет неудачу с картинками: снятое отправляет ещё раз, а иначе загружает маску на сцену заново и снимает её. */
  async retryPictures(): Promise<void> {
    if (this.pictures.hasUnsent) {
      this.applyPictures(await this.pictures.resend())
      return
    }
    this.pictures.reset()
    await this.retryPreview()
    if (this.isOpen) await this.takePictures()
  }

  @action
  private applyPictures(urls: PictureUrls | null): void {
    if (!urls) return
    this.pictureUrls = urls
    this.arePicturesStale = false
  }

  @action
  private async load(id: string): Promise<void> {
    this.request?.abort()
    const request = new AbortController()
    this.request = request
    this.status = LOAD_STATUS.loading
    this.loadFailure = null

    try {
      const showroom = await this.source.get(id, request.signal)
      if (request.signal.aborted) return
      runInAction(() => {
        this.saved = { title: showroom.title, fit: showroom.fit, modelId: showroom.modelId }
        this.title = showroom.title
        this.fit = showroom.fit
        this.model = modelOf(showroom)
        this.pictureUrls = picturesOf(showroom)
        this.status = LOAD_STATUS.ready
      })
      this.showPreview()
    } catch (error) {
      if (request.signal.aborted) return
      const failure = toFailure(error)
      runInAction(() => {
        this.loadFailure = failure
        this.status = LOAD_STATUS.failed
      })
      this.session.notice(failure)
    }
  }

  @action
  private applySaved(showroom: SavedShowroom, sentTitle: string): void {
    // Сервер обрезает пробелы. Набранное во время сохранения не трогаем
    if (this.title === sentTitle) this.title = showroom.title
    this.id = showroom.id
    this.pictureUrls = picturesOf(showroom)
    this.arePicturesStale ||=
      showroom.modelId !== this.saved.modelId ||
      !isSameFit(showroom.fit, this.saved.fit) ||
      showroom.previewUrl === null ||
      showroom.cutoutUrl === null
    // Полной версии на сцене нет, для снимка её загрузят по ссылке: пусть она будет свежей
    if (this.previewVersion === PREVIEW_VERSION.phone && this.model?.id === showroom.modelId) {
      this.model = modelOf(showroom)
    }
    this.saved = { title: showroom.title, fit: showroom.fit, modelId: showroom.modelId }
    this.isSaving = false
    this.isSaved = true
  }

  @action
  private refuse(failure: Failure): void {
    this.isSaving = false
    const isModelGone = failure.fields.includes('modelId')
    const isTitleWrong = failure.fields.includes('title')
    if (isModelGone || isTitleWrong) {
      this.problems = { title: isTitleWrong ? 'unprintable' : null, model: isModelGone ? 'gone' : null }
      this.refusals += 1
    } else {
      this.saveFailure = failure
    }
    this.session.notice(failure)
  }

  @action
  private takeModel(model: UploadedModel | null): void {
    if (this.problems.model === 'uploading' && !this.upload.isActive) this.clearModelProblem()
    if (!model) return
    // Съёмка прошлой модели уже ни к чему: сцену займёт новая
    if (model.id !== this.model?.id) this.pictures.reset()
    this.model = model
    this.wantedVersion = this.defaultVersion
    this.isSaved = false
    this.showPreview()
  }

  @action
  private clearModelProblem(): void {
    this.problems = { ...this.problems, model: null }
  }

  private findModelProblem(): ModelProblem | null {
    if (this.upload.isActive) return 'uploading'
    return this.model ? null : 'missing'
  }

  @action
  private applyFit(fit: MaskFit): void {
    this.fit = fit
    this.mask.setFit(fit)
  }

  private showPreview(): void {
    if (!this.model) return
    const { model, lightModel, roomColor } = this.model
    const isPhone = this.previewVersion === PREVIEW_VERSION.phone
    this.mask.preview({ model: isPhone && lightModel ? lightModel : model, roomColor, fit: this.fit })
  }

  private abortRequests(): void {
    this.request?.abort()
    this.linkRequest?.abort()
  }
}

const createBlank = () => ({ title: '', fit: createDefaultFit(), modelId: null })

const picturesOf = ({ previewUrl, cutoutUrl }: SavedShowroom): PictureUrls => ({ previewUrl, cutoutUrl })

const modelOf = ({ modelId, roomColor, model, lightModel, report }: SavedShowroom): UploadedModel => ({
  id: modelId,
  roomColor,
  model,
  lightModel,
  report,
})
