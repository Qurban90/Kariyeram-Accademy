import { describe, expect, it } from 'vitest'
import { blocks } from './reader'

describe('reader.blocks', () => {
  it('abzasları və başlıqları ayırır', () => {
    expect(blocks('§1. Bayraq\n\nBayraq üç zolaqdır.\n\n\n2. Gerb\n\nGerbdə ulduz var.')).toEqual([
      { kind: 'h', text: '§1. Bayraq' }, { kind: 'p', text: 'Bayraq üç zolaqdır.' },
      { kind: 'h', text: '2. Gerb' }, { kind: 'p', text: 'Gerbdə ulduz var.' },
    ])
  })
  it('uzun nömrəli cümlə abzas qalır', () => {
    const long = '1. ' + 'söz '.repeat(30)
    expect(blocks(long)[0]!.kind).toBe('p')
  })
})
