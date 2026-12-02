import { npubEncode } from 'libp2r2p/nip19'
import { profileLightning, profileBitcoinAddress } from './profile-payments.js'

const HEX64_RE = /^[0-9a-f]{64}$/i
const MAX_NPUB_CACHE = 4096
const npubCache = new Map()

const text = value => typeof value === 'string' ? value.trim() : ''

export function encodeNpub (pubkey) {
  if (typeof pubkey !== 'string') return ''
  const key = pubkey.toLowerCase()
  const cached = npubCache.get(key)
  if (cached !== undefined) return cached
  const npub = npubEncode(key)
  if (npubCache.size >= MAX_NPUB_CACHE) npubCache.delete(npubCache.keys().next().value)
  npubCache.set(key, npub)
  return npub
}

export const profileName = profile => text(profile?.name) || text(profile?.display_name)
export const contactName = (profile, petname, npub) => petname || profileName(profile) || `${npub.slice(0, 12)}…`

export function profileDetails (person) {
  const metadata = person.profile ?? person
  const npub = HEX64_RE.test(person.pubkey ?? '') ? encodeNpub(person.pubkey) : text(person.npub)
  const nip05 = text(metadata.nip05)
  const identifier = nip05 || npub
  return {
    name: profileName(metadata),
    displayName: text(metadata.display_name), username: text(metadata.name),
    nip05, npub, identifier,
    lightning: profileLightning(metadata), bitcoin: profileBitcoinAddress(person),
    identifierLabel: !nip05 && npub ? `${npub.slice(0, 12)}…${npub.slice(-8)}` : identifier,
    about: text(metadata.about), banner: text(metadata.banner)
  }
}
