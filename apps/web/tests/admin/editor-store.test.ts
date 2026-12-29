import { configure } from 'mobx'
import { describe, expect, it, vi } from 'vitest'

import { ApiRequestError } from '#src/api/api-request-error'
import { LOAD_STATUS, PREVIEW_VERSION } from '#src/stores/admin/constants'
import { EditorStore } from '#src/stores/admin/editor'
import { ModelUploadStore } from '#src/stores/admin/model-upload'
import { PicturesStore } from '#src/stores/admin/pictures'
import type { EditorSource, ModelSource, UploadedModel } from '#src/stores/admin/types'
import type { SnapshotStore } from '#src/stores/snapshot'
import type { SnapshotResult } from '#src/stores/snapshot-types'
import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import { ADMIN_SHOWROOM_FIXTURE, UPLOADED_MODEL_FIXTURE } from '@maskshowroom/contracts/fixtures/showrooms'
import type { AdminShowroom } from '@maskshowroom/contracts/showrooms'

import { createDeferred, settle } from './deferred'

configure({ enforceActions: 'always' })

const SHOWROOM = ADMIN_SHOWROOM_FIXTURE
const OTHER: AdminShowroom = { ...SHOWROOM, id: 'other', title: 'Other' }
const NEW_MODEL: UploadedModel = {
  ...UPLOADED_MODEL_FIXTURE,
  id: 'new-model',
  model: { ...UPLOADED_MODEL_FIXTURE.model, url: '/api/models/new' },
}
const FILE = new File(['glTF'], 'mask.glb')
const PICTURES = { preview: new Blob(['jpeg']), cutout: new Blob(['png']) }
const UNAUTHORIZED = new ApiRequestError('Sign in first', { status: 401, code: 'unauthorized' })

const setup = ({ isTouchDevice = false } = {}) => {
  const get = createDeferred<Parameters<EditorSource['get']>, AdminShowroom>()
  const create = createDeferred<Parameters<EditorSource['create']>, AdminShowroom>()
  const update = createDeferred<Parameters<EditorSource['update']>, AdminShowroom>()
  const upload = createDeferred<Parameters<ModelSource['upload']>, UploadedModel>()
  const shot = createDeferred<Parameters<SnapshotStore['take']>, SnapshotResult>()
  const pictures = {
    setPreview: vi.fn(async () => ({ previewUrl: '/api/previews/new' })),
    setCutout: vi.fn(async () => ({ cutoutUrl: '/api/previews/new-cutout' })),
  }
  const session = { confirm: async () => {}, notice: vi.fn() }
  const mask = { preview: vi.fn(), setFit: vi.fn(), clear: vi.fn() }
  const store = new EditorStore(
    { get: get.method, create: create.method, update: update.method },
    new ModelUploadStore({ upload: upload.method }, session),
    new PicturesStore({ take: shot.method }, pictures, session),
    session,
    mask,
    isTouchDevice
  )
  return {
    store,
    session,
    mask,
    pictures,
    gets: get.calls,
    creates: create.calls,
    updates: update.calls,
    uploads: upload.calls,
    shots: shot.calls,
  }
}

/** Форма с загруженным шоурумом. */
const setupOpened = async (options?: Parameters<typeof setup>[0]) => {
  const context = setup(options)
  void context.store.open(SHOWROOM.id)
  context.gets[0].resolve(SHOWROOM)
  await settle()
  return context
}

describe('EditorStore', () => {
  it('loads a showroom, shows it on the stage and has nothing to save', async () => {
    const { store, mask } = await setupOpened()

    expect(store).toMatchObject({ status: LOAD_STATUS.ready, title: SHOWROOM.title, hasUnsaved: false })
    const { model, fit, roomColor } = SHOWROOM
    expect(mask.preview.mock.calls).toEqual([[{ model, fit, roomColor }]])
  })

  it('shows only the last of two showrooms opened in a row', async () => {
    const { store, mask, gets } = setup()
    void store.open(SHOWROOM.id)
    void store.open(OTHER.id)
    gets[1].resolve(OTHER)
    gets[0].resolve(SHOWROOM)
    await settle()

    expect(store).toMatchObject({ id: OTHER.id, title: OTHER.title })
    expect(mask.preview).toHaveBeenCalledTimes(1)
  })

  it('does not touch the stage when the form was closed before the answer', async () => {
    const { store, mask, gets } = setup()
    void store.open(SHOWROOM.id)
    store.close()
    gets[0].resolve(SHOWROOM)
    await settle()

    expect(mask.preview).not.toHaveBeenCalled()
  })

  it('previews an uploaded model with the current fit before anything is saved', async () => {
    const { store, mask, uploads, creates } = setup()
    await store.open(null)
    store.setFitValue('scale', '1.1')
    void store.chooseFile(FILE)
    await settle()
    expect(store.hasUnsaved).toBe(true)
    uploads[0].resolve(NEW_MODEL)
    await settle()

    const { model, roomColor } = NEW_MODEL
    expect(mask.preview.mock.calls).toEqual([[{ model, roomColor, fit: { ...DEFAULT_MASK_FIT, scale: 1.1 } }]])
    expect(creates).toHaveLength(0)
  })

  it('moves the mask at once without loading the model again', async () => {
    const { store, mask, gets } = await setupOpened()

    store.setFitValue('offsetY', '-12.5')
    store.setFitValue('rotationZ', '90')
    store.resetFit()

    const [x, , z] = SHOWROOM.fit.offset
    expect(mask.setFit.mock.calls).toEqual([
      [{ ...SHOWROOM.fit, offset: [x, -12.5, z] }],
      [{ ...SHOWROOM.fit, offset: [x, -12.5, z], rotation: [0, 180, 90] }],
      [DEFAULT_MASK_FIT],
    ])
    expect(mask.preview).toHaveBeenCalledTimes(1)
    expect(gets).toHaveLength(1)
  })

  it.each(['', ' ', '4.01', '0.2', '1e999', 'x'])('keeps %j in the field and off the mask', async (text) => {
    const { store, mask, updates } = await setupOpened()

    store.setFitValue('scale', text)

    expect(store.fitDrafts.get('scale')).toBe(text)
    expect(store.hasUnsaved).toBe(true)
    expect(mask.setFit).not.toHaveBeenCalled()
    // Молча сохранить прежнее число нельзя
    expect(await store.save()).toBeNull()
    expect(updates).toHaveLength(0)
    expect(store.refusals).toBe(1)

    store.setFitValue('scale', '4')
    expect(store.fitDrafts.size).toBe(0)
    expect(store.fit.scale).toBe(4)
  })

  it('knows that there is nothing unsaved when the changes are undone', async () => {
    const { store } = await setupOpened()
    store.setTitle('Changed')
    store.setFitValue('scale', '2')
    expect(store.hasUnsaved).toBe(true)

    store.setTitle(SHOWROOM.title)
    expect(store.hasUnsaved).toBe(true)
    store.setFitValue('scale', String(SHOWROOM.fit.scale))
    expect(store.hasUnsaved).toBe(false)
  })

  it('checks the fields before sending', async () => {
    const { store, creates, uploads } = setup()
    await store.open(null)
    await store.save()
    expect(store.problems).toEqual({ title: 'empty', model: 'missing' })

    store.setTitle('\u0000')
    void store.chooseFile(FILE)
    await settle()
    await store.save()
    expect(store.problems).toEqual({ title: 'unprintable', model: 'uploading' })
    expect(creates).toHaveLength(0)

    uploads[0].resolve(NEW_MODEL)
    await settle()
    expect(store.problems.model).toBeNull()
  })

  it('creates once and keeps what was typed while saving', async () => {
    const { store, creates, updates, uploads } = setup()
    await store.open(null)
    store.setTitle(' Fox ')
    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()

    const saving = store.save()
    expect(await store.save()).toBeNull()
    expect(creates.map(({ args: [body] }) => body)).toEqual([
      { title: ' Fox ', modelId: NEW_MODEL.id, fit: DEFAULT_MASK_FIT },
    ])
    store.setTitle('Fox 2')
    const created = { ...SHOWROOM, title: 'Fox', modelId: NEW_MODEL.id, fit: DEFAULT_MASK_FIT }
    creates[0].resolve(created)
    expect(await saving).toBe(created)
    expect(store).toMatchObject({ id: SHOWROOM.id, title: 'Fox 2', hasUnsaved: true })

    // Дальше это уже правка, а не второй шоурум
    void store.save()
    expect(updates[0].args[0]).toBe(SHOWROOM.id)
  })

  it('has nothing unsaved after saving, even when the server trimmed the title', async () => {
    const { store, updates, mask } = await setupOpened()
    store.setTitle('Fox ')
    void store.save()
    updates[0].resolve({ ...SHOWROOM, title: 'Fox' })
    await settle()

    expect(store).toMatchObject({ title: 'Fox', isSaved: true, hasUnsaved: false })
    expect(mask.preview).toHaveBeenCalledTimes(1)
  })

  it('returns the work after the session ended in the middle of it', async () => {
    const { store, session, mask, gets, updates } = await setupOpened()
    store.setTitle('Fox')
    store.setFitValue('scale', '2')
    void store.save()
    updates[0].reject(UNAUTHORIZED)
    await settle()
    expect(session.notice).toHaveBeenCalledWith(expect.objectContaining({ reason: 'unauthorized' }))

    store.close()
    expect(mask.clear).toHaveBeenCalled()
    mask.preview.mockClear()
    await store.open(SHOWROOM.id)

    expect(store).toMatchObject({ title: 'Fox', fit: { scale: 2 }, saveFailure: null, hasUnsaved: true })
    expect(mask.preview).toHaveBeenCalledWith(expect.objectContaining({ fit: store.fit }))
    expect(gets).toHaveLength(1)
  })

  it('forgets the work after "discard" and when another showroom is opened', async () => {
    const { store, gets } = await setupOpened()
    store.setTitle('Fox')
    store.discard()
    expect(store.hasUnsaved).toBe(false)
    void store.open(SHOWROOM.id)
    gets[1].resolve(SHOWROOM)
    await settle()
    expect(store.title).toBe(SHOWROOM.title)

    store.setTitle('Fox')
    store.close()
    await store.open(null)
    expect(store).toMatchObject({ title: '', model: null, fit: DEFAULT_MASK_FIT, hasUnsaved: false })
  })

  it('cancels the upload and the saving when the form is closed', async () => {
    const { store, uploads, updates } = await setupOpened()
    void store.save()
    void store.chooseFile(FILE)
    await settle()

    store.close()

    expect(updates[0].args[2].aborted).toBe(true)
    expect(uploads[0].args[1].signal.aborted).toBe(true)
    expect(store).toMatchObject({ isSaving: false, hasUnsaved: false })
  })

  it('points at the model that the server has already deleted', async () => {
    const { store, updates } = await setupOpened()
    void store.save()
    const fields = [{ path: 'modelId', message: 'Unknown model' }]
    updates[0].reject(new ApiRequestError('Check the fields', { status: 400, code: 'validation_failed', fields }))
    await settle()

    expect(store).toMatchObject({ problems: { model: 'gone' }, saveFailure: null, refusals: 1 })
  })

  it('switches between the full mask and the copy for phones, keeping the fit', async () => {
    const { store, mask } = await setupOpened()
    store.setFitValue('scale', '2')
    const { model, lightModel, roomColor } = SHOWROOM
    expect(store.previewVersion).toBe(PREVIEW_VERSION.desktop)

    store.showVersion(PREVIEW_VERSION.phone)
    expect(store.previewVersion).toBe(PREVIEW_VERSION.phone)
    store.showVersion(PREVIEW_VERSION.phone)
    store.showVersion(PREVIEW_VERSION.desktop)

    const { fit } = store
    expect(mask.preview.mock.calls.slice(1)).toEqual([
      [{ model: lightModel, fit, roomColor }],
      [{ model, fit, roomColor }],
    ])
    expect(mask.clear).toHaveBeenCalledTimes(1)
  })

  it('shows a new model from its full version, and one without a copy only as it is', async () => {
    const { store, mask, uploads } = await setupOpened()
    store.showVersion(PREVIEW_VERSION.phone)

    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve({ ...NEW_MODEL, lightModel: null })
    await settle()
    store.showVersion(PREVIEW_VERSION.phone)

    expect(store.previewVersion).toBe(PREVIEW_VERSION.desktop)
    expect(mask.preview).toHaveBeenLastCalledWith(expect.objectContaining({ model: NEW_MODEL.model }))
  })

  it('starts with the copy for phones when the panel itself is open on a phone', async () => {
    const { store, mask } = await setupOpened({ isTouchDevice: true })

    expect(store.previewVersion).toBe(PREVIEW_VERSION.phone)
    expect(mask.preview.mock.calls).toEqual([[expect.objectContaining({ model: SHOWROOM.lightModel })]])
  })

  it('takes a new link to the copy for phones too', async () => {
    const { store, mask, gets } = await setupOpened()
    store.showVersion(PREVIEW_VERSION.phone)
    const lightModel = { ...SHOWROOM.lightModel!, url: '/api/models/renewed-light' }

    void store.retryPreview()
    gets[1].resolve({ ...SHOWROOM, lightModel })
    await settle()

    expect(mask.preview).toHaveBeenLastCalledWith(expect.objectContaining({ model: lightModel }))
  })

  it('remembers that a heavy file was kept, until another one is uploaded', async () => {
    const { store, uploads } = await setupOpened()
    expect(store.isModelKept).toBe(true)

    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()
    expect(store.isModelKept).toBe(false)

    store.keepModel()
    expect(store.isModelKept).toBe(true)
  })

  it('takes a new link to the saved model for a repeated preview, but not over a newer model', async () => {
    const { store, mask, gets, uploads } = await setupOpened()
    const renewed = { ...SHOWROOM, model: { ...SHOWROOM.model, url: '/api/models/renewed' } }
    void store.retryPreview()
    gets[1].resolve(renewed)
    await settle()
    expect(mask.preview).toHaveBeenLastCalledWith(expect.objectContaining({ model: renewed.model }))

    void store.retryPreview()
    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()
    gets[2].resolve(SHOWROOM)
    await settle()
    expect(store.model).toBe(NEW_MODEL)
    expect(mask.preview).toHaveBeenLastCalledWith(expect.objectContaining({ model: NEW_MODEL.model }))
  })
})

/** Сохраняет форму: сервер отвечает тем, что ему прислали. */
const save = async (
  { store, updates }: Pick<ReturnType<typeof setup>, 'store' | 'updates'>,
  answer: Partial<AdminShowroom> = {}
) => {
  const saving = store.save()
  updates.at(-1)!.resolve({ ...SHOWROOM, ...updates.at(-1)!.args[1], ...answer })
  await saving
}

describe('EditorStore, pictures', () => {
  it('takes them again only when the site shows another file or fit, or has none', async () => {
    const context = await setupOpened()
    const { store, shots } = context

    store.setTitle('Fox')
    await save(context)
    expect(await store.updatePictures()).toBe(true)
    expect(shots).toHaveLength(0)

    await save(context, { cutoutUrl: null })
    void store.updatePictures()
    expect(shots).toHaveLength(1)
    shots[0].resolve({ pictures: PICTURES })
    await settle()

    store.setFitValue('scale', '2')
    await save(context)
    void store.updatePictures()
    expect(shots).toHaveLength(2)
    // Посадка — сохранённая, модель — та, что уже на сцене
    expect(shots[1].args[0]).toEqual({
      model: SHOWROOM.model,
      roomColor: SHOWROOM.roomColor,
      fit: { ...SHOWROOM.fit, scale: 2 },
    })
  })

  it('takes them of the new model and gives them to that model', async () => {
    const context = await setupOpened()
    const { store, uploads, shots, pictures } = context
    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()
    // Пока новую модель не сохранили, снимать нечего
    await store.takePictures()
    expect(shots).toHaveLength(0)

    await save(context, { previewUrl: null, cutoutUrl: null })
    const updating = store.updatePictures()
    shots[0].resolve({ pictures: PICTURES })

    expect(await updating).toBe(true)
    expect(shots[0].args[0].model).toBe(NEW_MODEL.model)
    expect(pictures.setPreview).toHaveBeenCalledWith(NEW_MODEL.id, PICTURES.preview, expect.any(AbortSignal))
    expect(pictures.setCutout).toHaveBeenCalledWith(NEW_MODEL.id, PICTURES.cutout, expect.any(AbortSignal))
    expect(store.pictureUrls).toEqual({ previewUrl: '/api/previews/new', cutoutUrl: '/api/previews/new-cutout' })
  })

  it('always asks for the full mask, by a fresh link when the copy for phones is on the stage', async () => {
    const context = await setupOpened({ isTouchDevice: true })
    const { store, shots } = context
    const model = { ...SHOWROOM.model, url: '/api/models/fresh' }
    store.setFitValue('scale', '2')

    await save(context, { model })
    void store.updatePictures()

    expect(shots[0].args[0].model).toEqual(model)
  })

  it('uses the saved fit even when the form already has another one', async () => {
    const { store, shots } = await setupOpened()
    store.setFitValue('scale', '3')

    void store.takePictures()

    expect(shots[0].args[0].fit).toEqual(SHOWROOM.fit)
    expect(store.fit.scale).toBe(3)
  })

  it('drops the pictures of a model that was replaced while they were taken', async () => {
    const context = await setupOpened()
    const { store, uploads, shots, pictures } = context
    void store.takePictures()
    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()
    expect(shots[0].args[1].aborted).toBe(true)
    shots[0].resolve({ pictures: PICTURES })
    await settle()
    expect(pictures.setPreview).not.toHaveBeenCalled()

    await save(context)
    void store.updatePictures()
    expect(shots[1].args[0].model).toBe(NEW_MODEL.model)
  })

  it('stays saved without the pictures, and takes them with the next saving', async () => {
    const context = await setupOpened()
    const { store, shots } = context
    store.setFitValue('scale', '2')
    await save(context)
    const updating = store.updatePictures()
    shots[0].resolve({ problem: 'no_3d' })

    expect(await updating).toBe(false)
    expect(store).toMatchObject({ isSaved: true, hasUnsaved: false, pictures: { problem: { kind: 'no_3d' } } })

    await save(context)
    void store.updatePictures()
    expect(shots).toHaveLength(2)
  })

  it('loads the preview again before a repeated shot', async () => {
    const { store, shots, gets, mask } = await setupOpened()
    void store.takePictures()
    shots[0].resolve({ problem: 'preview' })
    await settle()

    void store.retryPictures()
    expect(store.pictures.problem).toBeNull()
    const renewed = { ...SHOWROOM, model: { ...SHOWROOM.model, url: '/api/models/renewed' } }
    gets[1].resolve(renewed)
    await settle()

    expect(mask.preview).toHaveBeenLastCalledWith(expect.objectContaining({ model: renewed.model }))
    expect(shots[1].args[0].model).toBe(renewed.model)
  })

  it('stops taking them when the form is closed', async () => {
    const { store, shots, pictures } = await setupOpened()
    const taking = store.takePictures()
    store.close()
    shots[0].resolve({ pictures: PICTURES })
    await taking

    expect(shots[0].args[1].aborted).toBe(true)
    expect(pictures.setPreview).not.toHaveBeenCalled()
  })

  it('gives a new showroom its address without loading it again', async () => {
    const { store, creates, uploads, gets, mask } = setup()
    await store.open(null)
    store.setTitle('Fox')
    void store.chooseFile(FILE)
    await settle()
    uploads[0].resolve(NEW_MODEL)
    await settle()
    const saving = store.save()
    creates[0].resolve({ ...SHOWROOM, title: 'Fox', modelId: NEW_MODEL.id, fit: DEFAULT_MASK_FIT })
    await saving
    expect(store).toMatchObject({ id: SHOWROOM.id, openedId: null })

    await store.open(SHOWROOM.id)

    expect(store).toMatchObject({ openedId: SHOWROOM.id, isSaved: true, status: LOAD_STATUS.ready })
    expect(gets).toHaveLength(0)
    expect(mask.preview).toHaveBeenCalledTimes(1)
  })
})
