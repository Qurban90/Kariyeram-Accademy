import { describe, expect, it, vi } from 'vitest'

// api.ts şəbəkə və native modulları yükləyir: yalnız ApiFailure lazımdır.
vi.mock('./api', () => {
  class ApiFailure extends Error {
    constructor(public code: string, public status: number) { super(code) }
  }
  return { ApiFailure }
})

import { ApiFailure } from './api'
import { sendFinalAnswer } from './examFinish'

const fail = (code: string, status = 0) => () => Promise.reject(new ApiFailure(code, status))

describe('sınağın son cavabı (D-202)', () => {
  it('cavab göndərildi → bitir, cavab sayılıb', async () => {
    expect(await sendFinalAnswer(async () => ({}))).toEqual({ next: 'finish', counted: true })
  })
  it('şəbəkə, vaxt aşımı, server xətası → bitirmə çağırılmır (blocked)', async () => {
    for (const code of ['network', 'timeout', 'internal']) {
      const r = await sendFinalAnswer(fail(code, code === 'internal' ? 500 : 0))
      expect(r.next).toBe('blocked')
      if (r.next === 'blocked') expect(r.error.code).toBe(code)
    }
  })
  it('ApiFailure olmayan xəta da bitirməni dayandırır (network kimi)', async () => {
    const r = await sendFinalAnswer(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(r.next).toBe('blocked')
    if (r.next === 'blocked') expect(r.error.code).toBe('network')
  })
  it('out_of_order: cavab artıq qəbul olunub → bitir, sayılıb', async () => {
    expect(await sendFinalAnswer(fail('out_of_order', 409))).toEqual({ next: 'finish', counted: true })
  })
  it('time_up / session_closed → bitir, amma son cavab sayılmayıb', async () => {
    expect(await sendFinalAnswer(fail('time_up', 409))).toEqual({ next: 'finish', counted: false })
    expect(await sendFinalAnswer(fail('session_closed', 409))).toEqual({ next: 'finish', counted: false })
  })
})
