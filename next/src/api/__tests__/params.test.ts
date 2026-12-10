import { describe, expect, it } from 'vitest'
import { arrayParams } from '@/api/params'

describe('arrayParams (old axios 0.24 default serializer)', () => {
  it('serialises arrays as key[]=v and keeps brackets unencoded', () => {
    expect(arrayParams({ offset: 0, sortBy: ['a', 'user.lastname'], sortDesc: [true, false] })).toBe(
      'offset=0&sortBy[]=a&sortBy[]=user.lastname&sortDesc[]=true&sortDesc[]=false',
    )
  })
  it('drops null/undefined, keeps empty strings and zero, encodes values', () => {
    expect(arrayParams({ a: undefined, b: null, c: '', d: 0, e: 'x y&z' })).toBe('c=&d=0&e=x+y%26z')
  })
  it('emits nothing for an empty array', () => {
    expect(arrayParams({ sortBy: [], search: 'q' })).toBe('search=q')
  })
})
