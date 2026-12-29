import { PHONES, REHEARSAL_REPORT_EVERY } from './constants'
import type { FrameLoad, PhoneModel, QualityRehearsal, QualityStep } from './types'
import { phoneFrameTime } from './utils'

/**
 * Проверка качества руками. `?level=4` в адресе закрепляет ступень, `?phone=weak` изображает телефон: картинка настоящая,
 * но каждый кадр длится столько, сколько длился бы на нём. В углу видно, что сейчас на экране.
 */
export class Rehearsal implements QualityRehearsal {
  readonly level: number | null
  private readonly phone: PhoneModel | null
  private readonly startedAt = performance.now()
  private readonly badge = document.createElement('output')
  private frames = 0
  private reportedAt = this.startedAt

  constructor(query: URLSearchParams) {
    const [level, phone] = [query.get('level'), query.get('phone')]
    this.level = level === null ? null : Number(level)
    this.phone = phone !== null && phone in PHONES ? PHONES[phone as keyof typeof PHONES] : null
    this.badge.style.cssText =
      'position:fixed;top:0;right:0;z-index:9;padding:4px 8px;background:#000c;color:#fff;font:12px monospace;pointer-events:none'
    document.body.append(this.badge)
  }

  holdFrame(load: FrameLoad, from: number): void {
    if (!this.phone) return
    const end = from + phoneFrameTime(this.phone, load, (from - this.startedAt) / 1000)
    while (performance.now() < end);
  }

  report({ level, pixelRatio, shadowShare, shadowEvery, fps, isIdleAllowed }: QualityStep): void {
    this.frames += 1
    const elapsed = performance.now() - this.reportedAt
    if (elapsed < REHEARSAL_REPORT_EVERY) return

    this.badge.textContent = [
      `level ${level}`,
      `${pixelRatio}x`,
      `shadow ${shadowShare}${shadowEvery > 1 ? ` every ${shadowEvery}` : ''}`,
      `cap ${fps === Infinity ? 'none' : fps}`,
      isIdleAllowed ? 'idle' : 'no idle',
      `${Math.round((this.frames * 1000) / elapsed)} fps`,
    ].join(' · ')
    this.frames = 0
    this.reportedAt += elapsed
  }
}
