import { describe, expect, it } from 'vitest'
import { scrollDelta } from './keyboard'

describe('klaviatura sürüşməsi', () => {
  it('artıq görünən sahə üçün sürüşmə 0 olur', () => {
    expect(scrollDelta(100, 150, 0, 400)).toBe(0)
  })

  it('klaviaturanın altında qalan sahəni görünən zonaya qaldırır', () => {
    expect(scrollDelta(500, 550, 0, 400)).toBe(166)
  })

  it('sahənin altındakı əsas düymə (below) üçün yer saxlayır', () => {
    expect(scrollDelta(300, 350, 0, 400, 72)).toBe(38)
  })

  it('sahənin yuxarısını heç vaxt görünən zonadan çıxarmır', () => {
    expect(scrollDelta(50, 380, 0, 400, 200)).toBe(34)
  })

  it('yuxarıda gizlənən sahəni geri aşağı sürüşdürür', () => {
    expect(scrollDelta(-40, 10, 0, 400)).toBe(-56)
  })
})
