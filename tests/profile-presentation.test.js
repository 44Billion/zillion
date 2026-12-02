import { test } from 'node:test'
import assert from 'node:assert/strict'
import { npubEncode } from 'libp2r2p/nip19'
import { encodeNpub, profileDetails, profileName } from '../src/helpers/profile-presentation.js'

test('profile metadata prefers name and preserves a full shareable identity', () => {
  const pubkey = 'a'.repeat(64)
  const person = { self: true, pubkey, name: 'Old name', profile: { display_name: '  Display  ', name: '  username  ', nip05: '  me@example.com ', about: 'A\n\nB', banner: 'https://example.com/banner.jpg' } }
  const data = profileDetails(person)
  assert.equal(data.name, 'username')
  assert.equal(data.identifier, 'me@example.com')
  assert.equal(data.npub, npubEncode(pubkey))
  assert.equal(data.about, 'A\n\nB')
  assert.equal(person.profile.nip05, '  me@example.com ')
  assert.equal(person.profile.name, '  username  ')
})

test('missing or malformed metadata stays absent and npub is shortened only for display', () => {
  const npub = npubEncode('b'.repeat(64))
  const data = profileDetails({ name: 'Local contact label', npub, profile: { display_name: {}, name: ' ', nip05: [], about: null, banner: false } })
  assert.equal(data.name, '')
  assert.equal(data.identifier, npub)
  assert.ok(data.identifierLabel.includes('…'))
  assert.ok(data.identifierLabel.length < npub.length)
  assert.equal(data.about, '')
  assert.equal(data.banner, '')
  for (const name of [undefined, null, {}, '', ' \t\n']) {
    assert.equal(profileDetails({ profile: { name, display_name: '  Fallback  ' } }).name, 'Fallback')
  }
  assert.equal(profileDetails({ self: true, profile: {} }).identifier, '')
  assert.equal(profileDetails({ profile: { display_name: ' ', name: 'username' } }).name, 'username')
})

test('ordering names ignore non-text metadata and retain the existing name priority', () => {
  assert.equal(profileName({ name: 42, display_name: '  Display  ' }), 'Display')
  assert.equal(profileName({ name: {}, display_name: [] }), '')
  assert.equal(profileName({ name: '  User  ', display_name: 'Display' }), 'User')
})

test('encodeNpub normalizes hex case, matches npubEncode and returns empty for non-strings', () => {
  const lower = 'c'.repeat(64)
  const expected = npubEncode(lower)
  assert.equal(encodeNpub(lower), expected)
  assert.equal(encodeNpub(lower.toUpperCase()), expected)
  assert.equal(encodeNpub(lower), expected)
  assert.equal(encodeNpub(null), '')
  assert.equal(encodeNpub(undefined), '')
})
