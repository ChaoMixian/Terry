import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeWhitespace, isLikelyUrl, truncate } from './shared/utils.js'

test('normalizeWhitespace trims repeated spaces', () => {
  assert.equal(normalizeWhitespace('a   b\n c'), 'a b c')
})

test('isLikelyUrl detects http urls', () => {
  assert.equal(isLikelyUrl('https://example.com'), true)
  assert.equal(isLikelyUrl('not-a-url'), false)
})

test('truncate keeps short strings intact', () => {
  assert.equal(truncate('abc', 5), 'abc')
})
