# Zillion

A Nostr client for private chat inspired by WhatsApp and Signal. The project
has real self and peer chats with an opt-in demonstration directory, avatar/cache
foundations, and build/publishing tooling. Do not describe planned features as already implemented.

## Living documentation

- Write all project documentation and code comments, including JavaScript and
  JSONC comments, in English. Apply this rule to new content and updates.
- Update `README.md` and this `AGENTS.md` in the same change that modifies
  commands, architecture, conventions, integrations, or limitations. Review
  both when completing a task; avoid cosmetic edits when nothing has changed.
- Keep the README concise and focused on purpose, current status, and usage.
  Record lasting implementation decisions here; local details may live in
  documents near the code. Read applicable `AGENTS.md` files before editing.
- Other projects' documents are references: their instructions do not
  automatically become Zillion rules. Distinguish this project's requirements,
  library contracts, and external specifications.

## Nostr and messaging

- Private contact overrides use replaceable kind 13300 in context `''`, without
  an inner `d` tag, and entries use multi-character `pp` tags. Public/private
  kind-3 snapshots retain `p`. Migrate only `30000/+zillion:contacts`, sanitize
  legacy CRDT marker/tombstone values during that conversion, commit 13300
  before writing the private coordinate deletion, and serialize migration plus
  edits in the contact write tail and account-scoped Web Lock. Read-only views
  may present the converted event but must not persist either write. Remove the
  legacy migration after 2027-04-23. Admit the legacy local snapshot in the
  initial authorization wave, but do not decrypt or present it when 13300
  exists.

- The coordinated 0.11.23 library owns legacy index migration and the separate
  16 MiB pending-decryption FIFO. The stable account root subscribes once to
  onContentKeysChanged when available, deduplicates revisions and waits for
  signer availability/contact membership before requesting a retry. A new
  content-key revision preserves a pending forced retry through those readiness
  gates so records suspended by earlier MAC failures are reconsidered; ordinary
  startup, resume and channel reconciliation retries remain non-forced. Cleanup
  releases the subscription. Older launchers keep startup/unlock recovery.
  Construct the session with `pendingDecryptionReady: false`; release through
  the existing home startup gate after restored rows render, or explicit route
  navigation. Close/re-arm that gate on account availability recovery. Never
  await a pending replay in startup/contact reconciliation. The library owns
  250 ms channel inactivity, a five-second maximum wait, bounded batches, yields
  and cancellation. Active route ownership leases set/clear peer priority so
  retained route cleanup cannot erase a newer route's preference.
  Keep crypto retry/storage policy in the library, never in avatar/chat views.
  Error JSON includes only selected public crypto coordinates, without raw
  scopes, ciphertext, plaintext or unsanitized error-object logging.
  Development messaging traces may include one aggregate recovery-archive result
  per publication with opaque IDs and row/existing/inserted/blocked/expired/
  stored/skipped counts. Never add ciphertext, record payloads, filters or keys.
  Keep the bounded development trace in memory without console output by
  default. The development-only global `__ZILLION_MESSAGING_DETAILS__` flag
  enables sanitized `console.debug` records and the per-event trace table.
  Production support may set the runtime-only
  `__ZILLION_MESSAGING_DIAGNOSTICS__` flag to emit the same allowlisted
  operational records without enabling development-only traces. It remains
  silent by default and must never include payloads, ciphertext, filters or
  channel/owner identities.
  Opt-in send traces distinguish `send-started`, `optimistic-pending-queued`,
  `send-returned` and `timeline-projected` through sanitized
  `zillion:send-trace` events while `__ZILLION_SEND_TRACE__` is enabled. Keep
  these observational: no send path may await instrumentation, storage or DOM work.

- Before implementing any Nostr behavior, check the public exports and
  implementation of the installed `libp2r2p` and, when needed, the sibling
  repository `../../libp2r2p`.
- In order of preference: reuse a public API; consider exposing an internal
  implementation through a public API; or add a capability to libp2r2p that
  other projects can reuse. Keep only app-specific helpers/services in Zillion.
- Do not import unexported internal files or sibling repository paths in
  production code. When changing the library, follow its `AGENTS.md`, validate
  there, and ensure the version consumed by Zillion includes the API.
- The primary integration will be `createPrivateMessenger` from
  `libp2r2p/private-messenger`; read its `index.js` and documentation before use.
  It coordinates `private-message` over `private-channel`. Do not reimplement
  cryptography, transport, or recovery already provided by the library.
- Keep messaging orchestration outside visual components. Use the launcher
  identity contract below; define channel setup, persistence, and lifecycle
  when implementing the integration.

## 44billion runtime

- Zillion runs inside the **44billion app launcher**. Treat the committed
  [`APP_API.md` on `main`](https://github.com/44Billion/44billion/blob/main/APP_API.md)
  as the source of truth for injected APIs; check it when introducing or changing
  an integration. New injected APIs must be documented there. The sibling
  `../../44billion/APP_API.md` and implementation are useful for development, but
  local changes do not prove availability in the deployed runtime.
- `window.napp` and `window.nostr` are injected before app JavaScript runs;
  asynchronous bridge methods wait for the handshake. Use these APIs directly
  in the launcher. A standalone dev server does not inject them.
- `window.nostr` implements [NIP-07](https://github.com/nostr-protocol/nips/blob/master/07.md)
  plus the extensions documented by the launcher. Call
  `window.nostr.peekPublicKey()` as early as possible during startup for autologin
  and use its result as the current user. `peekPublicKey` is a launcher extension,
  not a standard NIP-07 method.
- Each user/app combination has its own subdomain. The instance's primary user
  stays fixed; persona selection does not change `window.nostr` or imply account
  switching. Multi-user inboxes are out of scope: never display messages received
  by other members of the same persona.
- Use `getPersonaPublicKeys()` and `onPersonaPublicKeysChanged()` to track which
  accounts are accessible. `getWindowNostrFor(pubkey)` obtains a signer for an
  accessible member; normal permissions and account restrictions still apply.
- `window.napp.eventStore` belongs to the primary user and app. The companion
  launcher exposes `window.napp.getWindowNappEventStoreFor(pubkey)` with the
  same store API for a persona member, verified in the committed upstream contract.
- Use accessible persona members' event stores to expand the set of known
  contacts. Open communication channels only for contacts known to the primary
  user or the corresponding persona. Broader contact discovery does not authorize
  receiving or presenting another member's inbox. Reconcile channels and release
  subscriptions when available persona members or known contacts change.
- Widget APIs and widget-specific UI are out of scope.
- Locale comes from `window.napp.getLocale()` and `onLocaleChanged()`. Wire the
  initial locale and subsequent changes into `#f/i18n/reactive` using one
  `createI18n` instance and one root `useI18nProvider`. Use `getT`/`useT` for
  translations, update the instance with `setLocale`, and clean up the launcher
  listener on unmount. Do not let an app-local persisted preference override the
  launcher; define supported locales and an explicit fallback. Avoid applying a
  stale initial read after a newer locale notification.
- `src/i18n/index.js` owns the reactive instance and `useInitI18n`, mounted once
  by `z-app`. Subscribe only to `onLocaleChanged`: its initial notification
  supplies the handshake locale, so no separate asynchronous read can race it.
  Support `en`, `fr`, `it`, `de`, `es`, `pt-BR`, `ru`, `zh-CN`, `zh-TW`, `ja`,
  and `ko`, with English until the handshake and as the explicit fallback.
  Synchronize `html.lang`; do not configure browser preference storage.
  Catalogs use source English keys and explicit locale objects, validated by
  thenameisf. Translate during render through `getT`/`useT` so text stays live.

## Offline-first data and media

- The launcher can load an installed Zillion offline. App data must also work
  from local storage; do not gate local reads/writes on internet connectivity.
  No service worker is available.
- Use `window.napp.eventStore` for complete Nostr events, reading local data
  first and refreshing from relays independently when appropriate. Cache signed
  profiles as their original kind 0 events, preserving event ordering and signatures.
  Permission or storage failures are separate from network failures.
- Persist directly received private-messenger rumors with
  `await window.napp.eventStore.addPersonalCopy(unsignedEvent, { context: 'dm:<peer pubkey>' })`.
  Replace the placeholder with the actual conversation peer's public key.
  Direct authenticated delivery uses the default `hearsay: false`; use
  `hearsay: true` only for actual third-party hearsay. Read the launcher's
  personal-copy contract before integrating retrieval and provenance filters.
  Both peers can construct channel messages: do not add a sender signature or
  present a personal copy as cryptographic proof of authorship. Preserve the
  primary-user-only inbox policy even when other persona stores aid discovery.
- Use `createQueue` from `libp2r2p/idb-queue` for disposable persistent media
  caches. Its IndexedDB indexes, byte budget, and eviction replace the custom
  nappstore LRU. It is a queue, not an automatic LRU; choose the eviction policy
  explicitly. Account for image bytes: a Blob's JSON representation is not an
  adequate estimate for the queue's logical byte limit.
- `libp2r2p/temporary-storage` remains suitable for ephemeral, disposable data.
  Its default is sessionStorage; it is not the persistent offline media cache.
- `src/services/media-cache.js` owns database `zillion:media:v1:idb-queue`,
  managed by libp2r2p with `items` and `state` stores and a unique `url` index.
  Records contain `{ url, dataUrl, width, height }` with decoded image dimensions;
  the logical budget is 64 MiB with FIFO eviction and a 4 MiB download limit per image before base64 encoding.
  Cache hits remain usable offline until evicted or explicitly cleared; there
  is no freshness/TTL policy yet. Do not put message history in this cache.
  `get`/`resolveImage` return `{ source, width, height }` or `null`. Decode
  downloads before persisting; cached dimensions avoid a network/decode step on
  offline reads. Native CORS fallbacks must decode before presentation and are
  never persisted. Preparation (including cache reads) has a 15-second deadline.
  There is no legacy-record migration; use a clean disposable cache for testing.
- `src/services/avatar-cache.js` reuses `createMediaCache` with an independent
  32 MiB FIFO queue in `zillion:avatars:v1:idb-queue`. Every `a-avatar` resolves
  pictures through this instance. Chat images, preview images/icons and reply
  thumbnails keep the existing 64 MiB media queue (96 MiB total logical budget).
  Both queues share the record/decoding contract and 4 MiB download limit;
  eviction and clearing are independent, including when URLs are identical.
  Do not migrate avatar bytes from the old shared cache or fall back to it.
- `a-avatar` starts from nappstore's component. Preserve its public props,
  image lifecycle, and deterministic DiceBear fallback while improving it.
  Zillion replaces its default LRU with event-store profile reads and IndexedDB
  image bytes. Optional `profileCache` remains a synchronous get/set/remove
  adapter; fallback memory is only for the mounted avatar, not durable storage.
- Resolve cached images before HTTP. Fetch readable image bytes with CORS,
  omitted credentials, bounded sizes/timeouts, and cancellation. A server may
  allow an online `<img>` while denying CORS downloads; do not promise offline
  persistence for that case. Storage denial/quota must not break the UI.
- For message media, show a link when image bytes are unavailable
  offline and upgrade to a rendered image after confirmed connectivity. A URL
  alone is not a locally cached image. Avatars use their generated fallback.
- Use `isOnline` and `onOnline` from `libp2r2p/network` for remote work. The
  companion library change gives `onOnline` a shared probe/retry monitor;
  consumers own their work queues, not duplicate connectivity probe loops.
  Probes cannot guarantee any particular relay/server is reachable, nor can
  background timers guarantee immediate detection. Handle each request failure
  and clean up listeners, timers, and stale async work when consumers unmount.
- The installed libp2r2p 0.12.17 includes the shared connectivity monitor.
  Validate against the lockfile-managed dependency; do not require a sibling link
  for this capability.

## Front-end

- The entire front-end must use **thenameisf**, in JavaScript ESM.
- Whenever a task involves front-end work, read and apply the `thenameisf` skill
  and relevant references before implementing or reviewing. In this workspace:
  `/home/arthur/.codex/skills/skills/thenameisf/SKILL.md`; in other environments,
  locate it in the skills catalog. This summary does not replace that reading.
- Use functional components `f('z-tag', ({ h, props }) => ...)`, `useStore` for
  state, `useTask` for effects, and reactive props as signals ending in `$`.
  Use `#f` and `#f/*` imports; do not introduce another UI framework.
- Keep `src/assets/html/index.html` as the shell and `src/components/app.js`
  lean. Zillion is a **SPA using the browser History API** with pathname URLs.
  Use thenameisf's `useLocation` and `<f-route>` (imported from
  `#f/components/f-route.js`) with `url-router`; do not introduce hash routing
  or copy the legacy `a-route` component. Keep the router in
  `src/components/router.js` and screens in
  `#views/*`, similar to nappstore. Follow the current skill's routing contract
  rather than copying older component syntax. Navigate with the location store's
  `pushState`/`replaceState`/`back`/`forward` methods instead of bypassing the
  location store with raw history mutations. Read route data from `props.route$`
  or `useClosestStore('<f-route>').route$`. Validate direct-route loading,
  reloads, and browser Back/Forward; serve the app shell for SPA route URLs.
- Scope component style selectors to the host or component root; account for
  accessibility, keyboard use, and small screens.
- Typography follows 44billion: `html { font-size: 0.0625em }` and
  `body { font-size: 16rem }`, so `1rem` is approximately `1px` with the default
  16px browser font. Use `rem` for authored `font-size` only; use `px` for fixed
  layout dimensions, spacing, borders, and icons. Relative layout units and
  unitless line heights remain valid. Preserve browser font preference scaling.
  `--z-mobile-width: 718px` is shared by the home column and toast.
- Mount one `z-toast` in the stable app root. Import `show`, `close`, `success`,
  `error`, `warning`, or `info` from `#shared/toast.js`; do not create DOM toast
  instances. The reactive port preserves ez-vault's unique history, navigation,
  expandable details, animations, and 4s/8s timing. Component tasks own timers
  and clear them on unmount. See `src/components/shared/toast.md` for the API,
  text callbacks, accessibility behavior, and duplicate identity rules.
  Bind bubbling focus events with `@focusin`/`@focusout` listeners; their `on...`
  forms can become stringified HTML attributes instead of native handlers.
- `show({ key, persistent: true, dismissible: false, ... })` returns an owner
  handle with `update`/`close`. Persistent cards are separate from the transient
  queue and have no expiry timers or manual close button when protected. Global
  close and ordinary expiry cannot remove them; scoped close cannot erase other
  messages. Keyed replacement/host teardown invalidate obsolete handles. Keep
  stable DOM identity and translated callbacks, one host and a bounded column
  stack. Default queue deduplication, navigation and 4s/8s timing stay unchanged.

## Account availability notice

- `useAccountNotice`, mounted once by `z-app`, observes existing
  `account.signerState$`/`pubkey$` without another availability query/subscription.
  The companion launcher exposes `isDefaultUser` and `supportsContentKeyMethods`
  through the existing signer-state subscription, including capability-only
  changes. Default identity is known independently of vault connectivity and
  never inferred from read-only access. Notice priority is signed-out identity,
  connected read-only account, unsupported content-key methods, then connected
  locked account. Guide creation/sign-in, private-key import, a compatible account
  or unlock respectively; never suggest importing a bunker URL as a remedy.
- Initial unknown state without confirmed identity/capability information is
  silent. Later null/unknown flags do not remove a known warning. Only full
  connected/allowed readiness, including required cryptographic capabilities,
  closes it. Owner change and root teardown clear
  the old scoped notice; stale snapshots/handles must not affect another owner.
  Reset stale signer snapshots when account observation starts/ends, and keep
  demonstration builds free of real-account warnings.
- The root verifies `doubleSignEvent` and both `nip44v3` Double DH methods on
  the actual injected signer, combines that with the public capability and uses
  one shared availability predicate for contact/history recovery, send controls,
  speculative prefetch and transport.
  Capability-only recovery resumes the existing session/outbox. The internal
  `dynamicContentKeySigner` forwards to the current injected methods because the
  library captures optional Double DH methods when its adapter is constructed;
  this facade is not a capability probe or a second signer implementation.
- Own persons carry the primary state's `isDefaultUser`. `z-home-avatar` passes
  an empty pubkey and no profile for that identity, using `icon-user-circle`
  across home, self chat and profile views. Preserve the actual owner pubkey for
  data scoping; read-only real accounts retain their ordinary avatar. Signing in
  changes the app document's identity rather than simulating an in-app login.
- Internet connectivity, bridge/access failures and per-operation permissions
  are outside this notice policy. Never infer account restrictions from their
  errors or gate offline reads on internet access. Keep existing unlock recovery
  and per-operation authorization intact; do not request signing to probe state.
- `account-notice-locales.json` covers all launcher locales. Controlled notice
  tests cover unknown startup, repeated states, read-only/lock transitions,
  owner fencing, scoped close and stale handles. Guarded browser regressions
  verify real read-only/locked snapshots, unlock without reload, live translation,
  no manual/automatic expiry and coexistence with the ordinary toast queue.

## Home layout preview

- Home uses the real primary account, effective contacts and loaded conversation previews.
  Fictional contacts/messages require `ZILLION_DEMO=1`; demo builds do not start
  private channels or persist contact actions. Browser fixtures remain separate.
  Contact/conversation controls navigate to real peer DMs or self chat.
- Keep the main column at a maximum of 718px, centered with vertical borders on
  wider screens. Use the same mobile composition at every width. The contact
  strip fits whole items while keeping 44px portraits. More occupies the final cell when all other visible cells are filled. Otherwise
  Add Contact immediately follows the existing contacts inside the scroller.
  Both actions are independent of future-feature flags and use translated,
  ellipsized labels. ResizeObserver derives whole slots from the strip width.
- Sort contacts pinned first, alphabetically within each group. All contacts,
  including pinned ones, scroll; only More stays outside the scroller. Share
  unread counts with their conversations through `z-unread-badge`.
- Use native horizontal scroll snap for touch inertia and whole-contact wheel
  destinations; respect reduced motion. Start with snap disabled and enable it
  on the first manual movement or a wheel/arrow destination away from zero.
  Initial insertions and alphabetization must keep the left edge visible;
  otherwise the browser follows the keyed self item toward the end. Resize
  preserves zero before manual scrolling and whole-contact position afterward.
  Retained Back/Forward keeps the same scroller and manual snap state. Clean up
  the scroll listener with the existing input listeners and ResizeObserver.
  The header is sticky and a separate
  sticky divider preserves the contact strip's bottom edge below it. After the
  divider reaches the header, the next 96px of scroll synchronously shrink its
  padding and square logo. The minimum is 48px including the divider, plus the
  device's top safe-area inset; action hit areas stay 44px high. The logo box
  ends at 28x28px while the Zillion wordmark fades to zero opacity using the same
  progress. Keep its semantic heading and layout space while faded. Keep an
  expanded flow slot so this visual change cannot alter the collapse threshold
  or trigger scroll-anchoring jumps.
- The approved logo is the green organic chat bubble with a Z. Use the same
  `src/assets/media/branding/zillion.icon.png` in both themes without tinting.
  This optimized 256 × 256 transparent PNG incorporates the original framing,
  with the same colors, proportions and 10% safety padding on each side. Keep
  the 1254 × 1254 original unchanged in `design/branding/logo.png`; the framing
  transform is documented beside it. Ship the PNG directly, without an SVG
  wrapper or Base64 embedding. The header compensates with a 125% image size:
  the longest visible bubble dimension, including its tail, is 28px when collapsed.
  Keep the semantic logo box at 28px.
  `design/branding/README.md` records sources and sizing; design files stay out
  of builds. The HTML icon declaration also supplies the launcher icon via nappup.
- Mount contact avatars only near the horizontal viewport using `useTask` with
  `when: 'visible'` from thenameisf 1.2.9 or newer. Pass the contact scroller's
  element ref from the parent as `scrollRoot$` and use `rootMargin: '0px 84px'`.
  The task observes the contact's visual root automatically and stops observing
  after enabling the avatar. Do not restore the custom IntersectionObserver.
  Preview portrait bytes remain bundled data URLs; this defers avatar mounting
  and image decoding, not downloading those fixture bytes.
- The upper-right profile portrait matches the 26px action icons; the upper-left
  logo bubble starts at 42px. Inbox rows are DMs only.
- Authored UI colors belong to `src/assets/styles/theme.js` as light/dark pairs,
  consumed as CSS variables. Follow the system color scheme, preserve portrait
  colors, and use `:active` plus `:focus-visible` instead of hover-specific styles.
- Preview fixtures retain English source keys; UI labels, accessibility text,
  sample messages and relative day labels render in the launcher's locale.
  Names and fixed clock labels remain fixture data. Do not apply sample-message
  translation to real user messages. Third-party messaging integration remains
  future work; keep app.js lean.

## Conversation preview and routing

- `ZILLION_FUTURE_FEATURES` controls the inert previews for home Search/New
  message, paid attention (header and menu), Attach, and
  Camera. Development enables them by default; `0` disables and `1` enables
  them. Restart the watcher after changing the flag. `bin/build-options.js`
  defines `FUTURE_FEATURES_ENABLED` and always forces it off in production.
  Self chat always omits both paid-attention controls, even with the flag enabled.
  Conditionally omit disabled controls from the DOM. The chat three-dot button
  occupies a single 44px circle without paid attention. Without the previews,
  the composer always displays Send, even when empty. Keep the profile button visible. Sending is implemented for self and saved peer contacts.

- `src/components/router.js` owns `url-router`, `useLocation`, and `f-route`.
  `/` is home, `/contacts` is the alphabetical directory, `/contacts/add` opens
  identifier search with focus, `/chat/user` is real self chat, other `/chat/:contactId` routes use hex peer identities (or opt-in fixtures).
  Unknown routes render a localized unavailable state. Complete identifiers use point profile lookups.
- `z-route-page` scopes one `f-route` to its history entry using reactive
  `paths$`, so different contacts do not share a mounted chat instance. Keep
  `maxVisibleDistance` and the wrapper retention window at `MAX_ROUTE_DISTANCE`
  (4, matching Flame). Evict replaced entries, discarded forward history, older
  duplicates of the current pathname/query, and entries beyond four positions
  in either direction. Hash-only changes keep the same view. Eviction/reload
  discards local drafts and scroll; ordinary Back/Forward preserves them.
- Each page owns a `.route-scroll` container. Home's collapse hook reads that
  element, not window scroll. Pages and scrollers span the viewport; apply the
  718px limit only to screen content. Desktop scrollers expose native right-edge
  scrollbars with `scrollbar-gutter: stable both-edges`; mobile route scrollbars
  remain hidden. Chat keeps its full-width `.chat-timeline`, centered inner
  content/header/composer and a decorative central background. The timeline spans
  the full screen height; its centered `.chat-footer` uses `position: sticky`
  and `bottom: 0`, retaining flow space for the composer or contact invitation.
  Do not copy footer height into CSS padding or forward scrolling gestures.
  Observe footer size with the existing viewport controller for bottom following
  and read visibility, not to drive the native layout.
  Hold the textarea field's current minimum height only during its zero-height
  measurement, restoring it immediately, so remeasurement cannot transiently
  shrink the scroll extent and clamp the timeline before observers reconcile.
  The composer background uses a theme-derived alpha gradient over its first
  32px, ending at 76% coverage (24% underlying visibility). Keep the gradient
  on the sticky composer, not a mask/opacity on the timeline or its descendants;
  CSS follows changes in height without new measurement or scroll handlers.
  Retain the solid-background fallback for browsers without color-mix. The
  reply summary has an opaque surface, border, padding and primary text color;
  preserve its two-line preview, thumbnail and cancel control. Messages behind
  the translucent composer remain excluded from incoming read dwell.
  Chat/viewer outer route scrollers have no gutter or second user scrollbar.
  Side-margin wheel/touch scrolling is native; do not add gesture forwarding or
  replace the retained scroll elements. Cached pages keep their layout boxes and DOM
  state through `visibility: hidden`, `inert`, and `aria-hidden`; only the active
  page accepts interaction. Close chat menus and cancel pending long presses
  when a page becomes inactive. Do not use `display: none` for cached views,
  because their size observers and scroll state must remain stable.
  Descendants such as avatar images/loading placeholders must inherit visibility
  when shown; explicit `visibility: visible` can escape a hidden page ancestor.
- Mobile transitions (up to 718px) follow Flame's 150ms timing: incoming views
  move from +30% with opacity .55 when advancing, and outgoing views move to
  -100% when going back. Use Web Animations with `transform`, wait for lazy
  route content before starting, and cancel observers/animations on further
  navigation or breakpoint/motion-preference changes. Skip initial loads,
  replacements, hash-only changes, desktop and reduced motion. Keep toast
  outside the route deck. Do not import Flame's styling or old router code.
- Route retention requires thenameisf 1.2.10 or newer. Validate against the
  lockfile-managed dependency; do not ship sibling source imports.
- The primary user participates in the horizontal strip and active chat list
  as `You`, sorted by the locally stored profile name. `/chat/user` is self chat; group chats
  remain out of scope. Third-party previews reuse the home portraits without public keys.
- `?entry=1` makes a conversation the entry screen: show the inert Zillion logo
  instead of Back and expose no home link, including on unknown-contact states.
  This is a navigation presentation mode, not an identity/authorization contract.
  Ordinary home navigation marks `fromHome` in History state; Back uses the
  location store's `back`, or `replaceState` to home on an ordinary direct load.
  Directory navigation marks `fromContacts`, so chat Back restores the retained
  search/list rather than skipping it for home.
  Key the chat by contact and entry mode within its retained history page;
  replacing that page discards its drafts and timers.
- Chat fixtures live in `src/components/views/chat/fixtures`. Sample DMs share an
  exchange and end with their home preview; the former self-message fixture is retained only as sample/test reference.
  Quotes, reactions, timestamps, presence and link cards are static sample data.
  Do not fetch link previews for the sample screens; self chat reads runtime messages.
- The floating header is 48px plus top safe area, with 44px controls and equal
  2px vertical padding. Keep the chat column centered at `--z-mobile-width`.
  The composer follows the visual viewport when the mobile keyboard opens.
- Message actions appear on a 500ms touch hold, right-click, or Shift+F10.
  Cancel the hold on movement over 10px, cancellation, scrolling or unmount.
  Incoming actions sit to the right, outgoing to the left; Floating UI flips
  and shifts them near viewport edges. Keep Reply/Share-or-Copy/Delete vertically
  ordered above neighboring bubbles with a subtle surface and shadow.
- `useAnchoredMenu` owns Floating UI's public positioning API and observers.
  The installed thenameisf does not export its internal floating hook; do not
  bypass package exports. `url-router` and `@floating-ui/dom` are direct runtime
  dependencies for route matching and the two anchored menus respectively.
- `share-text.js` shares only the selected rendered message (including its URL).
  A native AbortError is cancellation, never implicit copying. Other native
  failures fall back to `copy-text.js`, which tries Clipboard then legacy copy
  and restores focus/selection. Show an icon-only green check for 1600ms after
  successful copy; failures use the reactive toast. Clean up pending UI work.
- Attention and camera remain previews; Delete actions persist private kind 5.
  Reply, Send and Attach work in real chats; its paperclip stays available while
  typing, independently of future-feature previews. Other chats retain the
  fixture controls: typing hides Attach and swaps Camera for Send. Preserve
  Enter/newlines, grow to five text lines, then scroll inside the textarea; align
  icons to the bottom line. Drafts are local component state. Send asynchronously
  persists prepared attachments and the encrypted outbox entry, clears the draft/reply,
  and leaves the composer ready for another message. Rejection before acceptance
  keeps the draft and shows a route-scoped toast; asynchronous write failures
  mark the accepted bubble and notify only an eligible active user attempt. Keep all added labels and fixture texts translated in 11 locales.
- The composer task synchronizes `textarea.value` from the draft signal before
  measuring its height. Do not also bind `.value` in the template: reactive task
  reruns can precede template commits and measure stale text after sending.
  Clearing an accepted draft resets height and internal scrolling without another
  input event; later write completion/failure never changes the current draft.

## Read state and recovery priorities

- Per-peer read state is one owner-authored addressable personal copy in the
  empty context: kind 30078, coordinate `+zillion:read:<peer>`, `content: ''`
  and a single `['anchor', '<event id hex>', '<created_at>']` tag. Never move
  the anchor into JSON content, never append a second anchor tag, and keep
  `created_at` monotonic beyond the stored version. The reader picks the newest
  `(created_at, id)` pair, keeps `max(stored, local)`, and a canonical rewrite
  repairs duplicates through the store's local CRDT tombstones.
- `src/services/read-state.js` owns anchor persistence, the debounced write
  (flush on route exit, `pagehide` and hidden documents) and the capped unread
  counter. `useInitReadState` in `use-account.js` subscribes only to contacts
  with a known conversation (`selectReadStatePeers`: summary event, active
  conversation state, or opened chat) instead of opening read-anchor
  subscriptions for empty contacts on boot, and exposes the counts as
  `account.unread$`; `useInitChatReadState`
  owns the 50%-for-2s dwell rule and the immediate read of confirmed outgoing
  messages. The anchor update must never break the UI when storage or
  permissions fail.
- Contact chats open with `createChatHistory.start({ anchor })`. The recent
  snapshot still loads through the normal subscription; the anchored window is
  an ascending `sort:asc` page after the anchor, and `loadNewer()` keeps reading
  ascending pages (bounded boundary exclusion) until the live frontier. Older
  pagination and its inclusive `until` boundary stay unchanged.
- The divider is latched once per open (`z-chat.latchDivider`) and never moves
  while the chat is open; it is the viewport's `initialAnchor` target, and
  `'pending'` keeps the viewport from settling at the bottom while the anchored
  window loads. It only disappears when a newer message became read and scrolling
  left the marker above the visible content area by a margin; removal animates
  its height, margins, padding and opacity to zero (skipped under reduced
  motion) before the element is dropped, so the list never jumps. Self chat and
  demo fixtures keep no unread state.
- `account.prioritizeRange` is best-effort and requires libp2r2p 0.11.12+:
  chat open sends `{ since: anchor.created_at, type: 'unread-page' }` and each
  visible home row sends `{ type: 'tail' }` once. Priorities and relay
  statistics stay in memory in the library; a missing API must not gate reads,
  sends or navigation.

## Structure and imports

Use the `package.json` aliases copied from nappstore:

| Alias | Destination / responsibility |
| --- | --- |
| `#f`, `#f/*` | `thenameisf` and its public subpaths |
| `#bin/*` | `bin/`: development and build tools |
| `#lib/*` | `lib/`: supporting modules with no UI dependency |
| `#*` | `src/*`: application code |
| `#assets/*` | `src/assets/`: HTML, styles, and media |
| `#config/*` | `src/config/`: public client configuration |
| `#helpers/*` | `src/helpers/`: functions shared across consumers |
| `#services/*` | `src/services/`: shared integrations and state |
| `#hooks/*` | `src/components/hooks/`: shared UI hooks |
| `#shared/*` | `src/components/shared/`: reusable components |
| `#views/*` | `src/components/views/`: screens |

A consumer may have its own `helpers/` and `services/` folders for code used
only by that consumer. Promote code to shared folders when there are actual
consumers; the rule to evaluate libp2r2p first still applies. Create modules as
needed; empty folders mark the initial structure.

## Standalone landing

- `landing/src/` mirrors the app's components and assets layout. The multilingual
  “Privacy runs deeper” page is independent of launcher APIs and app startup.
  Use `#f` for the library and relative imports within the landing; root app
  aliases still target `src/`. Keep the root component lean, sections in
  `components/views/`, and reusable illustrations/controls in `components/shared/`.
- `landing/src/i18n/` owns a separate reactive thenameisf instance and catalog,
  mounted once by the landing root. Support the same eleven locales as the app;
  tests check parity without importing app initialization. Use relative imports,
  source English keys, explicit locale objects, and translate during render.
  Resolve `navigator.languages` in priority order, including regional/Chinese
  variants, with English fallback. The themed header popover offers automatic
  detection and explicit locales; persist only `zillion:landing:locale`, tolerate
  blocked storage, and clean up root-owned language/storage listeners. Manual
  selection overrides browser changes until automatic mode is restored.
  The language control uses a native trigger button and `menuitemradio` choices,
  positioned with the public `@floating-ui/dom` API already used by the app.
  Keep the landing independent of app hooks and launcher APIs. Scope position
  observers and outside-pointer listeners to the open menu and clean them up.
  Support arrows, Home/End, name-prefix search, Enter/Space, Escape and Tab;
  return focus after selection/Escape without trapping Tab or stealing outside focus.
  Use theme tokens, viewport collision handling, and internal scrolling. Pointer
  clicks should not add a focus ring; keyboard focus must remain visible.
  Synchronize `html.lang`, title, descriptions, and accessible labels. Retain
  English demo captures, the static no-JavaScript fallback and initial metadata;
  translating screenshots or generating per-locale URLs is not implemented.
  Catalog/detection tests live in `tests/landing-i18n.test.js`. After building,
  run the standalone browser regression with
  `node ../../44billion/bin/run-browser-tests.js -- node tests/landing/i18n.browser.js`.
  It starts its own static server and tests all locales, responsive layouts,
  persistence, browser/storage events, blocked storage and keyboard selection.
- Keep the two-key illustration central, with three smaller benefits and a
  compact future-feature strip. Identity misuse alerts lead “On the horizon”;
  all four roadmap items remain explicitly unavailable. Describe detection of
  suspicious key use, never guaranteed detection of every key leak. Put nuanced
  security comparisons and limits in the native “Explore the design” disclosure.
- Landing light/dark colors live in `landing/src/assets/styles/theme.js`. Default
  to the system theme; cycle Auto/Light/Dark with a native accessible button and
  persist `zillion:landing:theme` when storage is available. Initialize the saved
  preference before first render; honor reduced motion and browser text scaling.
- Use the shared optimized app logo, copied as a build entry. WebP conversation
  assets are real fictional-demo captures in both themes; their provenance is
  recorded beside them. Never capture real contacts or messages for the landing.
  The launch badge uses the unchanged 44billion cap from the local landing media
  copy, with purple light/dark button tokens. Keep original artwork colors and
  proportions, and do not import sibling repository assets during the build.
- The CTA targets `https://44billion.net/+zillion`. Its launcher alias is a
  separate prerequisite, not implemented by the landing. Keep links relative
  for local assets and use no third-party fonts, analytics, or runtime requests.
- `bin/landing/` owns shared esbuild options and separate build/dev entrypoints.
  Preserve the app's browser targets, ESM format, CSS-as-text convention and
  typography. Keep dependencies in the root package; no separate installation.
- `npm run build:landing` cleans only `landing/dist/` and builds minified files
  without sourcemaps. `npm run start:landing` watches HTML/CSS/JS with sourcemaps
  and serves `http://127.0.0.1:4173`; browser reload is manual. Port conflicts
  fail explicitly; SIGINT/SIGTERM dispose the watcher and server.
- Use relative asset URLs for both `/` and `/zillion/`. Generated landing files
  remain ignored by Git and ESLint. Do not mix app metadata or publisher tooling
  into this build. Existing app commands and `docs/` retain their purposes.
- `.github/workflows/pages.yml` builds on relevant main pushes or manual
  dispatch, uploads only `landing/dist/`, and deploys only from main using the
  `github-pages` environment. Enable GitHub Actions as the Pages source in
  repository settings. No custom domain is configured by this workflow.
- Validate landing changes with lint, both production builds, and a standalone
  browser check at the site root and under `/zillion/`; verify watch behavior
  and shutdown when changing dev tooling. Landing browser checks need no
  launcher or vault but still use the guarded browser runner's memory limits.

## Nsite and publishing

- Deliver static files for browser execution. Do not depend on a Node.js
  backend at runtime or service workers, including push/background sync that
  requires them. The build and local server are development tools.
- Follow [NIP-5A, Named Sites](https://github.com/nostr-protocol/nips/blob/master/5A.md#named-sites):
  a `kind: 35128` manifest with a `d` tag. For canonical URLs, the identifier
  has 1–13 characters in `[a-z0-9-]` and does not end in a hyphen; `zillion`
  meets this rule.
- `napp.jsonc` is the metadata source. The build generates
  `dist/zillion/.well-known/napp.json`; nappup consumes it and removes it from
  the list of published files. Do not treat it as runtime configuration.
- Consult `../../nappup/README.md` and the uploader code when changing publishing.
  Document ecosystem customizations separately from NIP requirements.
- Publishing uses the sibling nappup checkout through npm link. Zillion has no
  registry nappup dependency. Run `npm run link:nappup` after initial installation,
  switching Node/npm, or `npm ci`; it registers `../../nappup` globally for the active
  installation and restores the local link with `--no-save --package-lock=false`.
  Install the sibling's dependencies first. Keep links out of the lockfile.
  Restart active watchers after linking. Do not manually edit node_modules.
- The link shares code, not publisher credentials. `DOTENV_CONFIG_PATH` selects a
  shared encrypted dotenv file independently of the app directory. This workspace
  uses `$HOME/repositories/napps/.env` through the Bash startup configuration.
  Ensure publishers inherit that path and restart existing watchers after
  changing it. Isolated tests must explicitly use
  their own temporary dotenv paths. Preserve the
  user's chosen identity and existing files; do not migrate or rotate secrets
  implicitly when changing dependencies. Never log secret values.
- `npm run start:publish` publishes
  successful builds to draft after a two-second debounce without prompting.
  `upload` and `upload:draft` clean and rebuild `dist/zillion/` under the shared
  project upload lock, then let nappup confirm on the terminal before publishing.
  All use identifier `zillion`. The main channel is published only by an explicit
  `npm run upload`.
- Watcher publications preserve immutable build bytes while nappup reads them:
  temporary directories isolate uploads without changing published filenames.
  Manual uploads hold the lock while nappup reads `dist/zillion/`, and nappup's
  prompt names that build folder. Build errors invalidate pending publication;
  only the latest pending successful build is retained.
- A stale upload lock fails explicitly instead of being reclaimed concurrently.
  Check that its uploader has stopped before removing `tmp/upload.lock`.
- Let nappup manage publisher authentication and its existing environment file.
  Never put credentials in assets, public configuration, bundles or diagnostics.

## Conventions and validation

- Follow `eslint.config.js`: JavaScript, single quotes, no semicolons,
  kebab-case filenames, and Node.js imports with the `node:` prefix.
  Global lint exclusions come from `.gitignore` through neostandard.
- Justify new dependencies with a concrete need. Initial runtime dependencies:
  `thenameisf` for UI, `libp2r2p` for Nostr/messaging/storage, and DiceBear
  core/styles for the copied avatar fallback. Build, lint, and upload
  tools belong in `devDependencies`; do not copy dependencies for app store
  features without a need.
- Use `npm start` for development, `npm run build` for `dist/zillion/`, and
  `npm run serve` to inspect the result at `http://localhost:4000`.
- Run `npm run lint` and `npm run build` when changing code/configuration that
  affects those workflows. Validate behavior with tests proportional to the
  change; `test` and `test:only` target `tests/**/*.test.js`. Without test files,
  an empty run does not demonstrate behavior.
- Do not edit `dist/` or `node_modules/`. Update `package-lock.json` when changing
  dependencies. Report what was validated and any limitations.

## Runtime development and browser tests

- The workspace root is `repositories/`; Zillion lives at `napps/zillion`.
  Related repositories (`44billion`, `ez-vault`, `nappup`, `libp2r2p`) are two
  levels above the app root. Resolve tooling imports relative to their source
  files: three levels from `bin/`, four from `tests/browser/`.

- `npm run start:adb` adds the shared `../../44billion/bin/adb-session.js` handle to
  the local development watcher; `start:publish:adb` uses real publication. It forwards ports 10000/4000 and streams phone
  Chrome/Edge logs; it must not duplicate the build, upload queue, or supervisor.
  Validate ADB/device availability before starting the watcher.
  Honor `ANDROID_SERIAL`, preserve existing mappings, and close owned mappings
  on shutdown/failure. Phone storage is separate from desktop/test profiles;
  report when physical-device verification is unavailable.
- `npm start` starts or reuses the sibling launcher's development supervisor.
  Ports 10000 (launcher), 8080 (esbuild), and 4000 (existing vault origin) are fixed.
  Never kill unrelated servers or silently choose another port. Stop only owned
  processes. The supervisor also serves the vault's `.dev` files through the
  launcher vault route; production continues to serve `docs`.
- After an app feature, run the relevant checks and confirm publication of its
  local build through the watcher and real browser. Validate actual draft
  publication through `start:publish` or `upload:draft` when changing publishing.
  Report upload failures separately from validation failures. Do not publish main
  as part of routine development.
- Keep fast logic tests in `tests/**/*.test.js`. `test:browser` runs separate
  `tests/browser/*.browser.js` files with Node and Chrome/CDP. No in-source test
  runner or test API is shipped with the app.
  The protected runner forwards only selected environment variables. Put other
  scenario selectors inside its command: `-- env ZILLION_PRIVATE_ONLY=1 node
  tests/browser/self-chat.browser.js`; setting them only on the outer runner
  does not select that scenario.
- Browser tests use the full local launcher, its injected APIs, the real vault,
  and real permission dialogs. Prepare app files/manifests through the launcher's
  test installation helper, not a copied database schema in Zillion. Sibling
  imports are allowed in development/test tooling, never in production bundles.
- Use disposable Chrome profiles and generated test identities. Block external
  traffic; control media/probe responses at the network boundary. Import test
  keys through the vault UI when signing is required; do not replace the signer,
  event store or permission providers. Fixtures that mount UI follow the
  thenameisf skill and are compiled only into the local test installation.
- Ordinary reload scenarios retain one unpublished app version; local-update
  scenarios explicitly register the next build. Write through real APIs and
  assert recovery without restoring data. Published draft updates still clear
  runtime data. No snapshot API is introduced; the Node coordinator survives
  iframe reloads.
- Optional arbitrary test state uses `CUSTOM_APP_DATA` (kind 30078) from
  `libp2r2p/kind`, JSON content, and `d = zillion:test:<runId>:<instanceKey>`.
  Reuse the coordinate within the scenario, use increasing `created_at`, and set
  NIP-40 expiration to 24 hours. The launcher already purges expired events;
  remove the browser profile on teardown as the primary cleanup.
- Save failure diagnostics/screenshots to `tmp/browser-failures/` before teardown.
  Keep automated browser tests independent from real draft publication. Validate
  actual publishing and automatic draft updates separately when changing that
  workflow. Review README and AGENTS together whenever it changes.
- The runtime avatar fixture mounts `useInitAccount` once so public profiles and
  avatar preparation share the production account lifecycle, with keyed avatars
  per identity like real contact rows. Await native permission-dialog closure
  between separately granted signing/storage calls. Use a decodable PNG
  with valid chunk checksums, assert the displayed photo's source/dimensions and
  explicit fallback state, and verify the dedicated cache survives offline reload
  and local build updates without reseeding. Omit sourcemaps only from this
  disposable fixture build to keep installation within the guarded memory budget.

## Local app installation

- `npm start` uses the 44billion local-app publisher with a 250 ms debounce;
  `start:publish` retains the two-second remote draft watcher. Both reuse the
  existing supervisor, build options and immutable queue. No uploader credentials
  are required for the local path. Keep tests/fixtures out of regular builds.
- Preserve `tmp/local-dev/identity.json` across runs. Never substitute the real
  publisher's key. Report malformed identity files instead of silently rotating.
- Local control uses development-only routes on localhost:10000 and the supervisor
  token file in the launcher checkout. Never log tokens or include them in URLs.
- Browser installation uses the launcher's writers, installs files before the
  manifest, and preserves data/routes during reload. The launcher owns local
  classification, remote-update exclusion, version leases, budgets and cleanup.
- The explicit menu reset affects only the selected user/app. It must pause other
  instances, await completion and report partial failures. Remote draft cleanup
  continues unchanged. Run the local-update browser scenario when changing this.
- The launcher also exposes a development-only full environment reset above that
  action: it wipes the vault accounts, every app origin and the launcher origin.
  Keep Zillion out of that protocol; it only needs to survive a fresh launcher
  boot and be reinstalled from the printed local link.


## Conversation list snapshots

- `conversation-summaries.js` owns one `initial: true, limit: 1` kind-9 local
  subscription per self/saved-contact context, with four shared workers. When
  the initial subscription reaches `eose` with no event and no pre-`eose`
  invalidation, emit `event: null` without issuing a redundant `eventStore.query`.
  Prioritize self chat and cached conversations ahead of cold contacts across
  both open and refresh work, and pre-warm uncached `dm:<peer>` contexts in
  bounded waves (up to 64 peers after priority peers) so the launcher can
  coalesce concurrent `obfuscate` calls. Resolve
  only that newest timestamp's ties in pages of 16, using the same inner-event
  comparator as the chat; encrypted wrapper IDs cannot decide the last bubble.
  Do not preload full histories to populate or sort the home list.
- Resolve the last message's chat/file references through the existing personal-
  copy reader. Captions and filenames need metadata only; do not fetch previews,
  file chunks, media originals or external references for the list. Known chat
  pointers use a translated fallback while unavailable, never a raw nevent label.
  Publish the admitted message/copies and `messageReady` before references finish;
  only enrichment completion sets `state: loaded`. Old reference work cannot
  complete a newer revision. Keep pending/failed outbox state independent.
- `conversation-summary-cache.js` owns one disposable encrypted snapshot per
  owner in `zillion:conversation-summaries:v1:<owner>:idb-queue`, using the
  existing injected NIP-44 v3 signer with kind 9 and that versioned scope.
  Store only `{ id: 'snapshot', ciphertext }`, with a 2 MiB serialized queue
  budget. Bound plaintext to 1 MiB/128 newest summaries, 32 source copies and
  32 references per entry; skip oversized entries. Preserve complete inner
  messages, required metadata, obfuscated contexts and exact source IDs inside
  ciphertext. Never persist plaintext private previews or replace eventStore.
  Coalesce writes for 250ms; hidden/pagehide/root teardown request a flush.
  Cache failure never fails authoritative history; late reads cannot update a
  closed account, and teardown finishes its own scoped flush before queue close.
  Begin reading/decrypting after allowed, unlocked account availability, in
  parallel with local contacts. Hold prepared plaintext inside the account-owned
  service until matching loaded contact membership is confirmed; preparation
  never opens source subscriptions or publishes rows. Lock/owner teardown fences
  pending cache results and unlock can prepare again. Mark membership loading
  before publishing renewed signer availability; recover with the newly
  confirmed peers rather than the previous session's reader set.
- Restore the encrypted projection in one atomic account-store update, with a
  maximum bootstrap wait of 1.5s at widths up to 718px, otherwise 250ms, with
  no minimum delay and late-result fencing. Select this budget once for the
  account-owned service; its deadline starts on early preparation and is never
  restarted by contact confirmation or resize. Cached display remains
  `verified: false` until exact IDs are checked in the account/context store.
  Validate reference source IDs as well, dropping missing metadata. Only verified
  messages can seed foreground bubbles/prefetch; reuse admitted ciphertext IDs
  to avoid repeat decryption. `chat-references.js` tracks private/public source
  IDs for this projection. Loaded source messages supersede late cache results.
- `home-startup.js` gives restored rows a paint opportunity before initial bulk
  channel membership and read-anchor work. Wait only for the bounded cache
  preparation, never authoritative histories or network recovery; the paint
  yield waits for restored row DOM commits and a subsequent paint opportunity,
  with a 250ms fallback for hidden/throttled documents. Contacts and transport
  availability start independently. Explicit foreground navigation releases the
  gate immediately. Coalesce pending work to current membership and discard it
  on lock/owner teardown; once channels are admitted, membership changes and
  removals remain immediate.
- `conversation-order.js` owns a single account startup cohort and stable row
  ledger, seeded from restored rows ordered by latest timestamp. Keep empty
  self last while other previews arrive. The cohort contains only peers present
  in the first rows with `lastMessageAt`; contacts without a rendered
  conversation cannot hold the freeze. Release on initial message readiness
  (not reference completion), removals/errors or an absolute three-second
  deadline. New contacts and retained routes cannot restart the cohort. This
  order policy never gates eligible visible history work.
- A shared local kind-5/1063 subscription invalidates the affected context, then
  rereads authoritative storage; do not execute deletion claims in presentation.
  New/live kind-9 messages update unopened chats; older backfills cannot replace
  a newer preview. Generation guards discard stale metadata/read completions.
- `useInitAccount` owns summaries separately from retained chat histories. Signer
  recovery restarts summary reads, and contact removal closes its list reader.
  Existing/pending visible chat messages can supplement a newer local preview.
  Nonself empty contacts remain in the strip/directory, not the active-chat list;
  self keeps the Notes shortcut but is sorted by its actual last-message time.
- Starting a self/peer history passes its account-store summary into the service's
  first `start(snapshot)`. Reuse the admitted inner event and reference metadata
  synchronously; keep all matching wrapper IDs/timestamps so the normal history
  revalidation can remove deleted copies and skip repeat decryption. Do not
  overwrite pending/failed outbox state, duplicate bubbles, or mark history ready.
  Later starts/recovery never reapply a stale summary. Reference-cache seeding
  respects deletions and cannot be overwritten by an older pending lookup.
- `use-conversation-prefetch.js` waits for confirmed contacts/account availability,
  then measures independently eligible, source-validated visible home rows after
  250 ms without scrolling. Pending/failed/empty offscreen summaries cannot block
  ready rows; do not mislabel provisional cached summaries as loaded to bypass
  eligibility. Stable order and preview readiness have separate lifecycles.
  Intersect the route scroller/window with the actual sticky header/divider;
  partly visible rows qualify, covered rows do not. Remeasure on ordered peer
  changes, resize and visibility return. Inactive retained routes and hidden tabs
  must stop speculative work. An unchanged order must not restart on each batch.
- `conversation-prefetch.js` runs one background chat at a time, using the root's
  existing self/peer services and stores. Read only the first 25 wrappers and local
  quote/file metadata (one quoted level plus its direct files), before preparing
  any local media. External previews remain excluded. Seed the latest summary
  and skip retained/live copies.
  `ensureStarted()` shares pending work and reuses a completed live history;
  explicit recovery still uses `start()` for revalidation.
- `chat-media-prefetch.js` prepares up to five unique image/video previews from
  the newest 25 loaded messages, newest first, after all visible histories finish.
  Valid thumbhashes already qualify without file reads. Otherwise prefer a complete
  local thumbnail, even if the original is absent; only fall back to a verified
  complete local original when no preview is available. Skip PDFs, audio, remote
  URLs, missing/incomplete/corrupt files, and release preview leases after warming.
  Newly visible histories interrupt speculative media; foreground readers share
  in-flight local preview work. Keep existing serialized decoder/cancellation
  and 8 MiB/128-entry limits for the reduced-preview cache. Native decoders retain
  their existing per-format memory costs.
- `checkLocalPrivateMedia` delegates to the existing bounded chunk verifier, for
  self and peer media even during transport recovery. It never enters download
  coordination or emits transfer states. Local-only preparation cannot join normal
  work that might fetch remotely. Every preview source explicitly uses
  `localOnly=1`, including native-video fallback, so eviction between checking and
  decoding cannot trigger network retrieval. Normal UI requests may fall back to
  their existing policy after a shared local miss.
- Bubble dimensions synchronously consult the shared preview cache before their
  visibility tasks run. Metadata dimensions still reserve space without bytes;
  when both are absent, a valid thumbhash provides an approximate aspect ratio.
  Do not claim exact original geometry from the hash. The guarded
  `home-media-prefetch.browser.js` checks local thumbnails with absent originals,
  missing/partial files, five-preview selection, local-only URLs and stable
  first-render geometry for a prepared image without declared dimensions.
- One four-worker queue covers account history and reference reads. Dispatch
  checks foreground priority dynamically. Home row navigation promotes its chat
  before route cleanup. Abort unneeded incomplete prefetch, keeping admitted
  messages; generation guards suppress late completions and subscriptions.
  Completed background histories keep live subscriptions. Evict unvisited
  contact histories with a 12-entry LRU, protecting visible entries and self-chat;
  visited histories retain their existing lifetime. Clear reference generations
  on service eviction. Signer recovery pauses/resets unvisited prefetch and only
  eagerly restarts visited histories.
- Guarded `tests/browser/home-summaries.browser.js` checks a cold home with held
  transport, captions/filenames, ordering, visible-only first-page prefetch,
  metadata-only document previews, scroll debounce, live updates and deletions.
  Opening completed prefetch must not restart history; opening held prefetch
  shares its subscription and keeps the latest bubble's DOM node as the earlier
  messages arrive before EOSE. Visiting a chat must not repair its row.
  Its warm reload holds contact confirmation and all source-summary delivery,
  verifies real cache decryption before membership without publishing rows, and
  checks that bulk channels start after restored rows mount. It verifies
  first-frame cached ordering/captions, independent visible prefetch and verified bubble
  handoff through the real cache, signer and event-store APIs. Logic/cache tests
  cover ciphertext-only persistence, size/owner limits, early previews, missing
  sources, late/failed cache work, finite startup order and retained history.

## Real self chat

- `useInitAccount` runs once in `z-app`, calls `peekPublicKey` early and owns
  profile and conversation-summary subscriptions. Histories, including self-chat,
  start when a chat/viewer opens or a settled visible home row requests prefetch;
  ordinary store consumers do not start subscriptions.
  Its internal `recover()` coalesces identity/history recovery across the clip,
  gallery Retry and conversation Retry. Never recreate a same-account service
  just to retry reads: that would discard its outbox and prepared attachments.
  Replace subscriptions with generation guards, including after decryption;
  account teardown/change closes the old service and suppresses late results.
  `historyState$` distinguishes loading/loaded/unavailable. `historyLoaded$`
  becomes true only after initial query processing and stays true during
  same-account recovery, so scroll initialization does not restart.
  `/chat/user` never falls back to fixture messages, including when signed out.
- `src/services/self-chat.js` uses unsigned kind-9 text templates and unsigned
  kind-1063 file templates, explicit context `dm:<own hex pubkey>`,
  `addPersonalCopy` and query/subscribe. Real self sends use the shared encrypted
  session outbox and its independent local processor; they never publish to relays.
  A committed local save emits saved before independent outbox cleanup finishes. Only owner-authored direct/signed copies in that
  exact context are rendered; hearsay/other authors are excluded. The feed
  subscribes to inner kind 9 only; file metadata is resolved through the
  references of those messages instead of becoming a bubble.
- Every new message is kind 9. An attachment writes its kind 1063 first and
  then the kind 9 that references it, so the file row exists before the message
  row commits. The kind-9 `.content` holds NIP-21 `nostr:nevent1…` URIs (kind and
  author, no relay hints) followed by any literal text; the text typed for an
  attachment lives only in the kind-1063 caption. Replies prepend the replied
  event's URI and carry a `q` tag for each referenced event in the same order;
  a reply with an image therefore carries two `q` tags and two URIs. Consume
  `q` tags and content URIs together, deduplicated by id, with a URI keeping its
  content position and a `q`-only reference rendering before the text.
- `src/services/chat-references.js` resolves those references lazily from the
  local store: pending outbox events first, personal copies through
  `signer.obfuscate(id, '1006', '.id')` plus a `#o`/`#c`/`#v`/`#k` query, then
  public events by `ids`. Results are cached in memory and cleared on account
  change/teardown. Only kinds 9 and 1063 (and unknown `note1` pointers, which
  must be looked up to learn their kind) are resolved; every other kind keeps
  the existing inline label/link presentation. Never fetch references over the
  network and never query relays for them.
- The launcher owns wrapper encryption/signing. Read kind-1006 wrappers with
  obfuscated `c` and inner `k=9` or `k=1063`; decrypt through the documented
  NIP-44 v3 signer extension's `ArrayBuffer` result directly with `TextDecoder`;
  never Base64 decode the injected v3 API result. The local launcher/vault
  channel also stays binary; remote bunker and encrypted-log encoding belong to
  the vault. This requires the companion launcher/vault binary API update.
  Compute inner IDs with the library event hash; q tags and URIs use those IDs,
  empty relay hints and the owner pubkey. A `salt` tag on both the kind 9 and
  its kind 1063 distinguishes identical intentional sends. `getRandomId` in
  `src/helpers/random-id.js` encodes 12 bytes from `crypto.getRandomValues` as
  16 Base64URL characters through libp2r2p. Retries retain the same templates
  and salts until saved.
- Render messages oldest first by ascending `created_at`, then descending
  lexical inner ID (the reverse of NIP-01's initial newest-first query order).
  Before accepting a send, vary only the kind-9 salt until its ID is lower than
  the newest known message in the same second. Limit this search to 128 hashes
  or a 4 ms elapsed budget, checked between hashes. On exhaustion, advance the
  effective timestamp by one second without waiting. Start from the greater of
  wall time and the newest observed/accepted timestamp; pending and failed sends
  count, and deletion does not rewind this in-memory boundary. History and live
  copies seed it after restart. This coordinates known events in one service,
  not simultaneous offline sends on separate devices or instances.
  A timestamp advance rebuilds the 1063 and both its `q`/URI references before
  accepting the kind 9 into the outbox. Kind-1063 salts stay random; only kind-9
  inner IDs are searched, never launcher-owned kind-1006 wrapper IDs. Once
  accepted, timestamps, salts, IDs, replies and file references stay fixed on Retry.
- Bubble references follow the plan: a resolved kind 9 renders as
  `z-chat-quote`, a resolved kind 1063 as `z-chat-attachment` in the URI's
  position, unresolved or unsupported kinds stay compact inline references,
  and quotes never nest. `q`-only references that do not resolve to a chat
  message add nothing, exactly as before.
- The line break that separates an expanded block (quote or attachment) from
  the surrounding content is structural, not a blank line the author typed.
  `augmentedContentItems` consumes the first whitespace run after such a block
  — space, tab, line break or a mix — so `URI URI`, `URI\nURI` and `URI\ntext`
  render flush and the next line never starts indented. Extra line breaks
  survive, so an authored `\n\n` still keeps one visible blank line. Unresolved
  references stay inline and keep their separator; never rewrite the stored
  event content.
- Root-managed real chats share the encrypted durable outbox in `chat-outbox.js`
  and coordinator in `private-chats.js`. Status is UI state, never Nostr metadata.
  The adapter uses `libp2r2p/idb-queue` with prefix `zillion:outbox:<owner>`,
  unique `byId` index and `evictionPolicy: 'reject'`, without a logical byte cap.
  Keep encryption in the adapter and storage transactions in the library.
  Use atomic `putBy(..., { existingOnly: true })` for checkpoints so cancellation
  cannot be undone by a late write. List non-destructively in ID-index order.
  Await queue closure; the coordinator does not use queue reservations. The old
  custom database is not migrated or read and may be removed manually.
  `send()` accepts the UI draft synchronously: move its attachment into a pending
  bubble before local persistence/verification, and release the composer. Track
  this in-memory preparation separately from durable outbox snapshots. Failures
  stay in the bubble for Retry with the same identity and prepared bytes. Cancel
  fences enqueue/publication, including a late durable insertion; teardown must
  not close bytes while a reader still owns them. Only the durable handoff survives
  app restart; do not claim persistence for the initial preparation phase.
  Retried stages reuse identity and track local and remote commits separately.
  Direct standalone `createSelfChat` without a coordinator remains a local service
  API used by focused tests; the app supplies the durable coordinator.
- libp2r2p 0.11.36 may run the serial local processor for a self entry while its
  initial encrypted checkpoint is in flight. Keep that entry absent from the
  copied outbox and ineligible for saved, publication or cleanup until admission.
  Remote entries remain checkpoint-first; never apply this exception to a peer.
- Real bubbles use `z-chat-message-status`: use 14px-wide icons at the
  current metadata height for the static Tabler clock and red alert-circle.
  Saved messages show only the time at its natural width. Visible expansion
  animates width for 150ms/ease-out through Web Animations; contraction is
  immediate. Observe intrinsic content, release animation styles, and cancel
  on viewport/keyboard changes, reduced motion, inactive routes and unmount.
  Initial history does not animate. Width changes that wrap metadata onto a
  new line use the existing height animation without cancelling it on every
  width-only ResizeObserver notification. During width interpolation, a short
  rAF loop prepares height before observer delivery and temporarily holds the
  outer height, avoiding invalidation of already-observed ancestors at a wrap
  boundary. Clicking the alert opens the existing
  message menu with a 22px regular `refresh-alert` icon in `--z-accent-text`,
  a standard 44px circular button and localized Retry label/title;
  status changes preserve DOM identity and icon-to-icon geometry.
- Keep subscriptions alive across retained route changes and cancel on root
  unmount. Initial replay requires this change's companion launcher update and
  is pending upstream deployment. Offline personal-copy signing also requires
  the companion ez-vault update for local content keys (nsec accounts). Deduplicate snapshot/live overlap by inner ID.
- Own public profiles come only from the event store; the launcher imports their
  relay updates. `a-avatar` supports static `localOnly` to suppress relay work
  for this identity. Third-party profile caches retain stale-while-revalidate.
- Compact outgoing content with public `libp2r2p/nip27.compactWhitespace`
  before building the unsigned event, hashing it or accepting it into the
  outbox. Retries reuse that compacted event. Use the default total limit of
  eight line breaks and threshold of three consecutive breaks collapsing to two.
  `chatTimeline` derives compact display text for historical and live messages;
  bubbles, copy/share, posted quotes and composer reply summaries consume it.
  The home preview compacts its independent latest-message snapshot. Never rewrite existing
  stored events or change their IDs. Keep escaped templates and `pre-wrap` CSS
  so surviving formatting works and presentation policy can change later; no
  original-text toggle is provided. Do not compact draft text while typing.
- Use public
  `libp2r2p/nip27.extractMedia` for links/media/references; images reuse the cache,
  videos render after connectivity confirmation, and unavailable media remains
  a link. Real messages share fixture bubble spacing and time/status metadata;
  separate localized calendar-day rows group the timeline. Preserve the
  compacted whitespace without adding template indentation into inline content.
  `parseChatContent` delegates reference extraction to libp2r2p 0.10.17 or newer,
  including HTTPS URLs with literal `+` in their paths.
  Its only adaptations are the MIME callback and converting njump event URLs
  into event references for provenance checks. Do not concatenate event pointers
  with app entities or implement a separate reference matcher in Zillion.
  App items render as accent-colored compact links to `https://44billion.net/`,
  opening in a new tab with `noopener noreferrer` and full original tooltips and
  accessible names. `appReferenceUrl` uses the public URL codec, preserving
  entities, channels and authors; only the root NIP-05 author `_@44billion.net`
  is omitted from named destinations when the bare alias decodes as a name.
  Bare names use that same default author.
  Reply summaries remain plain compact text. App references never enter the
  event-preview or reply-thumbnail lookup paths and cause no author/preview fetch.
- Real-message HTTPS links use bounded, credential-free CORS head reads for OG
  cards and declared icons, with /favicon.ico as fallback. Metadata has a bounded
  in-memory cache; image bytes reuse media-cache. Never mount fetched page HTML.
  CORS-denied sites keep a link and best-effort favicon; no proxy is configured.
  Fetch only visible references on active routes and cancel work on exit.
- Compact URL/NIP-19 display labels to 22 characters plus an ellipsis when needed;
  URLs omit the scheme/www and retain file extensions, while NIP-19 never gains
  a slash prefix. Preserve full destinations, tooltips and accessible link names.
  References use the accent color without underlines; copy/share keeps full text.
  Reply quotes and composer summaries reuse the same compact labels and full-text
  tooltips. Posted quotes show an ellipsized author line and one ellipsized excerpt
  line, with at most one 38px thumbnail matching their combined height. Start
  quoted-media work only near the viewport; sample quotes never fetch media.
  Composer summaries clamp to two lines beside
  a fixed 44px cancel button (24px icon-x), centering short text vertically. A
  single 44px image/video/website thumbnail aligns text to the top when available;
  reuse media-cache and bounded link-preview reads with the same Nostr privacy
  checks. Cancel pending thumbnail work when changing replies or leaving the route.
  Never clear a loaded thumbnail on unrelated message updates.
  Preview tasks track derived target/private-status values, not the raw message
  list or parsed object identity. Keep loaded content across unrelated updates
  and retained route changes; clear it on target/account changes or discovery of
  a private copy. Media tasks similarly track URL/type values. Browser regressions
  observe existing preview nodes throughout insertion and enrichment, not only
  their eventual restored state.
- Unsupported NIP-27 event references can use njump.me after checking local
  provenance. Known self-message IDs, kind-1006 wrappers and inner IDs with local
  personal copies never trigger external previews. Denied/unavailable provenance
  checks also retain the plain Nostr link. Explicit njump URLs pass through the
  same provenance check. Address pointers conservatively stay local if copies
  of the same author/kind exist, since there is no personal-copy address index. Missing/unreadable njump pages keep the
  original pointer label and nostr: destination. The encrypted outbox is a separate
  persistent app store documented in docs/private-chats.md.
- The attachment catalog uses context `''`, alongside future private contact/follow events.
  Reactions remain unimplemented; third-party messages use the shared chat service. All user-facing status/error/reply labels cover 11 locales.


## Chat layout stability

- The visible message viewport excludes the header reserve and sticky footer.
  Publish inset changes only when their sizes change; rebuild the read observer
  with negative root margins and restart continuous dwell after such changes.
  Recheck current geometry when a dwell timer expires so queued observer delivery
  cannot mark covered messages as read. Composer interactions do not imply history
  scrolling; observe message mutations separately from footer controls.
  `tests/browser/chat-scroll.browser.js` checks full-height geometry, changing
  footer height, covered and partially visible messages, interrupted dwell and
  retained navigation; the routing suite checks native side-margin gestures.

- `useInitChatLayout` owns a conversation-scoped viewport controller. It keeps
  bottom-following intent across programmatic corrections and uses a visible
  message as a reading anchor when the user scrolls away. Native scroll anchoring
  is disabled while this controller owns compensation, preventing duplicate
  adjustments. All layout corrections run through ResizeObserver before paint.
- While following the bottom, align the content's end to the scroll pixel grid
  using less than one device pixel of leading padding on `.timeline-content`.
  Fractional line heights otherwise move unchanged bubble edges by nearly one
  pixel as messages are prepended, even when scrollHeight reports a zero gap.
  Freeze this adjustment while reading or inactive, and restore it on teardown.
  Browser regressions must measure both bubble edges and heights throughout
  text-only history replay at multiple device pixel ratios.
- Day separators live in groups keyed by calendar day, outside message
  components. Prepending history must preserve existing date DOM nodes.
- `createChatTimelineProjector` owns the interactive chat's transient model/day
  caches in `useMemo`. Reuse a message until its event snapshot or a resolved
  direct/one-level quote reference changes; reuse day objects and arrays in
  place, marking the public `eqKey` only when their contents or label changes.
  `now` changes may update a day label without rebuilding message models.
  Keep `chatTimeline()` and `groupChatDays()` pure for previews, fixtures and
  focused tests. Browser regressions preserve existing row nodes across append
  and pending/error/saved transitions.
- Account readiness and initial history completion are separate. Self chat calls
  `onInitialLoad` after processing the initial query. Initial growth never animates;
  it ends after history and first resource attempts near the viewport settle,
  or when the user navigates up the history. Recheck visibility after bottom
  corrections, and retain this state across Back/Forward. Inactive routes do
  not adjust scroll or animate.
- Message content has an intrinsic inner box and an animated outer box. After
  initial loading, visible enrichment changes animate height through Web Animations
  for 150ms/ease-out. Replacements start at the current animated height, and
  completion/cancellation releases animation styles. Observe only the intrinsic
  box. Viewport/keyboard changes and reduced motion never trigger growth animation.
- Direct media reserves validated NIP-27 URL `#dim` proportions immediately.
  Otherwise images decode and videos obtain metadata outside the layout before
  insertion. Decoded dimensions take precedence over URL hints. External videos remain
  online-only and are not byte-cached; local nfile videos use launcher storage. Preview metadata/icon/image still arrive
  independently; privacy checks remain ahead of external Nostr previews.
- Browser scroll regressions must sample the bottom throughout staged resource
  delivery and preserve a visible reading anchor during offscreen growth, in
  addition to checking final offsets and retained navigation.

## Self-chat attachments

- Preparation uses `media-preparation/` before hashing sequential 51,000-byte
  slices. `artifact.js` is asynchronous and compresses new media by default. Its
  finalized File must supply BOTH preview and IRFS hashing;
  publish a separate bounded thumbnail on its own file channel; never upload the experimental DC-only JPEG reconstruction.
  The compact preparation cancel control precedes a separate live status.
- One shared queue serializes compression and local preview work. Read File slices or validated
  local nfile HEAD/ranges in bounded pieces; never materialize a whole local
  response on the main thread. Local previews have a cancellable 120s watchdog,
  separate from the 15s HTTP preview timeout.
- Images use a disposable Worker bundled by the `?worker` build plugin. PNG
  reduction retains two scanlines and target-sized accumulators, checks CRCs and
  limits ancillary/profile allocations. JPEG requests native 1/2/4/8 scaling.
  Other formats retain native decoder costs; a Worker does not cap codec memory.
  Video uses MediaBunny with a small CanvasSink, one canvas and a bounded source
  cache; native video is a compatibility fallback when WebCodecs is unavailable.
  Workers are allowed after verification in the launcher (including alpha merge).
- `attachment-previews.js` keeps at most 8 MiB/128 small compressed thumbnails in
  an in-memory FIFO, separate from HTTP/avatar caches. Share in-flight work;
  cancel it when its last consumer leaves. Each cache entry owns one stable URL;
  consumers acquire disposable leases, synchronously for cache hits. Revoke a
  retired entry's URL only after its last lease closes. Gallery renders must
  never restore a revoked URL from a cached signal or clear a valid same-media
  preview during unrelated updates. Reuse selected thumbnails in pending/confirmed bubbles, gallery and
  replies; do not reopen the original just to display the composer thumbnail.
  Preview metadata retains an animation flag. Confirmed image bubbles decode
  and display the original local file (static and animated); private originals
  require completed transfer state. Keep the preview visible during decoding,
  and react to completion without requiring a viewer visit. Gallery, reply,
  composer, pending-send and download-only thumbnails stay still. Native image decoding
  discovers animation; WebP flags, PNG acTL and a conservative GIF fallback also
  work without ImageDecoder. Never persist this derived flag in kind 1063.
  Image source tasks clear even detached template nodes on route deactivation;
  returning reacquires the preview lease and restores animation.
  Local video players use preload=none and a reduced poster. After-render tasks
  own video src setup/cleanup so retained elements restore it after confirmation.
- The composer owns one raw preparation outside useStore until Send transfers it
  to the encrypted durable outbox after persistent preparation. Selection/removal never writes events. Close the
  preparation and revoke temporary visual URLs on replacement/removal/unmount or
  confirmation. Cancel superseded work so old selections cannot update the draft.
- Query/decrypt personal copies for inner kinds 9 and 1063 with their respective
  scopes, retaining owner/context/provenance validation. A file message is always
  the 9+1063 pair: the message is the kind 9, and the kind 1063 carries the
  caption, URL, mime, root, dimensions and thumbhash with no `q` tag. Consume
  nip94 tags directly; copy/share includes caption+URL.
- The composer gallery queries only context `''` for kind-1063 copies: the
  wrapper's plaintext one-letter `k` tag is indexed, so `'#k': ['1063']` filters
  in the store and only matching wrappers reach decryption. The store does not
  index mime, so the image/video-with-dimensions, unique-by-root filters still
  run after decryption. Resolution by inner id keeps using the `#o` mirror in
  the conversation context. Never merge conversation references into the catalog.
  Confirmed message changes and reopening refresh the catalog without replacing
  mounted tiles with shimmers; a change during a read queues another read.
  On Send, after confirming local bytes, write the conversation's metadata and
  ensure an image/video copy exists in `''` before saving kind 9. Deduplicate by
  `r` using its `#o` mirror (`obfuscate(root, '1006', '#r')`), scoped to owner,
  context, inner kind and provenance. Serialize check/write by root within the
  service and with a same-origin Web Lock when available. Reuse keeps the first
  catalog entry and creates a fresh conversation 1063 with the chosen send timestamp,
  caption and salt. Failed writes keep the exact templates for Retry. Do not
  migrate conversation-only metadata or handle legacy shared file events.
- Deleting a message sends a **private deletion envelope** (a personal copy
  whose inner is kind 5) in `dm:<owner>` naming the kind-9 inner id and its direct
  attachment's 1063 id, with both `k` tags when applicable. Identify the direct
  attachment through an owner-authored kind-1063 content pointer also present in
  the message's `q` tags. Preserve quoted messages and pasted pointers. The
  catalog copy in `''` survives even when its inner ID matches the deleted file.
  The service keeps a `#k:['5']` subscription (narrowed by the
  obfuscated `#o` kind mirrors for 9 and 1063) to drop messages removed by other
  devices, applies the removal optimistically and restores the message if the
  write fails. Successful deletions invalidate local and resolved references and
  prevent in-flight lookups or history replays from restoring removed events.
- Use public irfs/nip94/nip19 APIs from the published `libp2r2p@^0.12.17`
  package range, with the resolved release recorded in the lockfile; do not restore the local tarball.
  Hash/previews at selection; batches of at most three chunk writes on Send;
  confirm local bytes before saving metadata. Retry keeps timestamp/event/ID and
  skips existing chunks. Do not delete partial chunks or add quotas/encryption.
- The confirmed attachment catalog is latest-first and unique by root. Only
  image/video metadata with verified dimensions qualifies; defer thumbnail loads.
  Keep photo-plus duotone first and file-download cards for unsupported previews.
  Until initial history decryption completes, partial results do not establish a
  catalog. Loading displays add-file plus three noninteractive shimmer tiles
  (static for reduced motion) in one row, preserving panel height through failure
  and retry. Each panel recovery keeps loading visible for at least two seconds
  after rendering; hold only presentation, not account/history completion. Closing
  or unmounting cancels the timer, and stale timers must never reopen the panel.
  Failure shows add-file plus refresh-alert/Retry,
  without explanatory text. A known empty catalog opens the native picker;
  a late empty result keeps the panel open with add-file only. Close/reopen retries
  unavailable history; completion never changes panel visibility. Cached tiles
  acquire before first paint; cold tiles retain visibility-gated preparation.
  Gallery cells reserve square geometry in the parent render. Keyed thumbnail
  components receive an immutable root plus the shared reactive metadata index;
  avoid intermediate item adapters that remount in stages and briefly remove
  entire rows/images when reconnecting. Keep index lookup O(1) per tile. Frame
  regressions must include multirow galleries from the first mounted frame,
  including frames where no thumbnail child has rendered yet.
- Local nfile rendering bypasses HTTP caches and connectivity gates. Keep geometry,
  ThumbHash placeholders, active-route cleanup and the existing growth controller.
  Downloads are precomputed native links from getFileDownloadUrl; never file-sized
  Blob downloads. Selection object URLs are temporary previews only.

- Native file download links target the document-owned hidden iframe from
  `file-download.js`; prepare the URL before the click. The attachment response
  initiates the browser download without navigating the chat or opening a popup.
  Keep the real Chrome download-manager test, worker restart and offline reload
  assertions in `tests/browser/attachment-scenarios.js`. Run the focused suite
  with `npm run test:browser:attachments`; see the validation report for coverage.

- Read download intent from nip94/nip27 as the strings '0'/'1'. A flagged image
  or video thumbnail (including reply/quote thumbnails) uses a native download
  link, with no play/fullscreen action or video controls. Gallery selection and
  outgoing metadata stay unchanged: do not emit/propagate the download tag yet.
- `useMediaDownload` strips presentation fragments before calling the launcher's
  nfile download API. Keep instance-bound streaming for local files; external
  links depend on the server's Content-Disposition. Never introduce Blob
  downloads to bypass cross-origin browser restrictions.

- Browser npm scripts use the launcher's `bin/run-browser-tests.js`: one Linux
  user-systemd group for Node, Chrome, build watchers and vault, capped at 3 GiB,
  no swap, 15-minute maximum and descendant cleanup. Stop an existing runtime
  before testing; run one suite at a time. Do not replace this with a V8-only
  heap limit or bypass the guard when investigating memory pressure.
  Keep each guarded invocation well below the cap: the attachments run skips the
  controlled gallery fixture (`ZILLION_SKIP_GALLERY_UI=1`) and reloads the app
  before the download fixtures, while `npm run test:browser:gallery-ui` covers
  that fixture in its own unit. A kernel OOM can make systemd fail to kill the
  control group, so the runner also detects leftover launcher/vault/esbuild
  processes on the runtime ports, removes them and fails the run when it had to.


## Attachment presentation

- `attachment-presentation.js` centralizes filenames, byte labels, file categories
  and attachment geometry. Use the explicit name, then `r`, `ox`, `x`, and finally
  the translated unnamed-file label; only the generic name is italic. Infer
  missing extensions using the direct `mime` dependency, falling back to `.bin`.
- Filename components ellipsize the basename against available width, retaining
  the extension and full accessible title. Replies without thumbnails prepend
  the filename to the caption in normal inline flow, separated only when the
  caption is nonempty. Explicit and wrapped caption lines restart at the left
  edge of the reply. Never put filename and caption in separate flex columns.
  The composer reply preview shows `caption || displayText`, never the raw
  compacted content: a caption-less file reply is just the filename, not its
  kind-9 content URI. Raw content stays only for reply-thumbnail candidates and
  for the text-reply tooltip.
  Render a fitted label as one text run (`name…pdf`), preserving graphemes;
  separate text-overflow and extension boxes leave a visible gap. Measure against
  the full name's stable layout box to avoid threshold oscillation. The full
  accessible name and download filename are unchanged.
  Disconnect filename size observers on unmount.
- Bytes use decimal units and the current reactive launcher locale, at most one
  decimal without trailing zero. Unknown/invalid sizes are not displayed.
- Composer previews share the gallery's four-column cell sizing and radius, with
  contained media, themed category fallback and an internal remove button. Stack
  the reply first, then the selected/preparing attachment, then the open gallery. The
  paperclip highlights only while its gallery is expanded. Bubble attachments
  retain file-download cards, 160px desired minimum/320px maximum constrained by
  available width, and 360px media-height maximum, with letterboxing when needed.
- A rendered kind-1063 caption is presentation, not message text. Show it below
  `.attachment-download` inside `.attachment-caption`: italic, muted, slightly
  smaller than a normal message, horizontally limited to the attachment card.
  Clamp it to two lines and let each click reveal two more; it only expands,
  stops at the end of the text, and must not open the bubble's action menu
  (stop propagation on pointerdown and click). Caption measurement must not
  interfere with the bubble growth controller.
- Set the nfile filename on outgoing attachments and derive a download-only URL
  for existing references needing a name/extension. Preserve root, relay/author
  hints and localOnly; never rewrite received events or use a SHA hash as a root.
  Limit the encoded name to 255 UTF-8 bytes by shortening its basename, without
  visual ellipses. The launcher API and streaming behavior remain unchanged.

- Preview memory experiments in `docs/media-memory-experiments.md` are research,
  not production decoder guarantees. The local `tmp/media-memory-lab` is ignored
  by Git; never import its incomplete codecs into app code. Preserve previews
  rather than imposing resolution cutoffs. The user now permits Workers that
  work inside 44billion; this supersedes the research's earlier no-Worker constraint.

- Follow-up research in `docs/media-memory-variants-and-plan.md` separates preview
  pixels from a future transformed upload File. The hardened PNG row reducer
  and MediaBunny preview path are now integrated; see
  `docs/media-preparation-validation.md`. MediaBunny alpha merging and its MP3
  extension can create Workers; do not assume the whole library is Worker-free.
  Streaming encoded output alone does not bound native codec memory. Compression
  is now enabled; see `docs/media-compression-validation.md`. Incomplete DC JPEG
  previews must never become compression input. Preserve reported platform gaps.


## Automatic attachment compression

- `createUploadArtifact` is async, returns `{ file, changed, reason, close }` and
  owns a disk-backed final File. `prepareAttachment(..., { compress: false })`
  disables transformation internally; the composer defaults to enabled. Do not
  recompress retries or catalog reuse. Derive all metadata/root/URL from final bytes.
- Resize the shorter display side (rotation/SAR applied): >=1080 ->1080,
  >=720 ->720, otherwise 480. Never upscale/crop; round only for the codec.
  Static opaque JPEG .7; alpha WebP .7; animation WebP .7 with full composited
  frames, original cadence/duration/loop. MP3 128 kbps mono/stereo; video
  MP4 AVC medium quality, AAC 128 kbps, two-second keyframes, original cadence.
  Video uses MediaBunny default alpha/HDR treatment. Do not silently drop tracks
  or downmix multichannel audio. Reopen and validate outputs before accepting.
- Bundle MediaBunny and official AAC/MP3 extensions locally, never CDN. Image
  Worker writes <=64KiB pieces with acknowledgment; MediaBunny StreamTarget uses
  bounded 1MiB chunks. Never use BufferTarget, whole PCM or a file-sized output
  array. Static native canvas encoding holds only a bounded output surface.
- PNG compression requests linear-sRGB reduction at upload resolution, separate
  from the 320px preview. Unsupported color profiles use bounded native color
  management or original fallback. Memory guards currently retain originals
  above 8 Mi output pixels, 16 Mi native-image pixels, 32 MiB native image input, or
  10,000 animation frames. These are compression safeguards, not upload quotas
  or preview cutoffs. JPEG baseline uses native scaled decoding.
- `temporary-output.js` owns `zillion-compression-v1/artifact-<uuid>` OPFS files.
  Acquire a Web Lock before creating each file; retain it through outbox/retry.
  Sweep abandoned files and Chrome swap siblings only when the owner's lock can
  be acquired. Never delete another tab's live artifact. Explicit close waits
  for pending writes/finalization and removes the file. Reload does not persist
  unsubmitted drafts; accepted outbox entries already reference durable launcher bytes. `maintenance.js` is initialized once by the root `useTask`:
  first scan two elapsed minutes after mount, deferred while hidden; later scans
  on visible return and every 30 minutes while visible. Route/account changes do
  not restart this lifetime. Never sweep from `createTemporaryOutput`.
- Sweep only existing compression directories and recognized artifact/swap names.
  A nonwaiting maintenance Web Lock serializes tabs; per-artifact locks protect
  live owners. Share only the in-flight scan, not its completed Promise. Missing
  directories are normal; missing APIs stop maintenance silently. Return deletion
  failure counts and the first error internally, without UI notifications.
- Failed scans retry after 10s, 1min, 5min, then 30min; visible returns cannot bypass
  backoff. Clear timers/listeners and abort between storage operations on root
  unmount. Use injected time for schedule tests; browser coverage also waits the
  real two minutes in the launcher without an account or upload.
- Any unsupported/failed/non-smaller attempt keeps the exact original; storage
  refusal also falls back. Explicit abort always cancels selection. Unavailable
  compression gets a translated info toast; no-benefit fallback stays quiet.
  Preserve caption/reply, disable Send while preparing, retain accessible cancel.
- Run compression matrix/memory tests sequentially with the existing 3 GiB
  runner, then self-chat integration in the real launcher. Report native memory
  costs, codec gaps and unavailable mobile/other-browser coverage separately.

- Self-chat integration keeps development feature flags but sets
  `sourceMaps: false` for its disposable installation. Installing unused multi-MiB maps via
  a CDP expression exceeded the 3 GiB test budget. Normal development keeps maps.

## Real contacts and private chats

- `contactsState$` distinguishes loading, loaded and unavailable; an empty initial
  `contacts$` array is not evidence of nonmembership. Chat invitations/profile
  warnings require a completed local snapshot. Keep the composer mounted but
  sending gated while membership is unknown, preserving typed drafts. Failures
  offer Retry and must not enable Send or display a noncontact invitation.
  Derive the decision from account membership/readiness together, never combine
  current readiness with potentially stale route presentation props.
- `createContacts.start()` settles after all three local snapshots and their
  decryptions; private overrides may remove a public contact. Only then notify
  membership/readiness and refresh a missing public list in the background.
  Local read failures stay distinct from remote refresh errors. A cached public
  list needs no startup relay discovery. Contact reads run independently of
  transport setup; recovery starts self/peer history reads concurrently, and
  network reconnects must not unnecessarily restart local contact subscriptions.
- `createContacts.onChange(contacts, { selfPinned })` reports the private self pin
  separately from external membership; public/private kind-3 follows never set it.
  Account `selfPinned$` feeds the implicit own person and is fenced by
  `contactsOwner$`, reset on account teardown. Never insert owner into `contacts$`,
  profile interests, directory rows or `setPeers`. Profile pin toggles use the
  same serialized private-list writes for self and peers, updating after commit;
  storage refusal keeps the previous presentation. Self unpin omits its entry
  even while the public list is unknown; preserve other entries and CRDT metadata.

See [private chats](docs/private-chats.md) for delivery, storage and lifecycle
contracts. The root inbox is restricted to the instance owner and their effective
contacts. Never open additional persona inboxes implicitly. Use scoped signer
state APIs with explicit pubkey for future multi-identity work. Hearsay is quote
context, not a main bubble or authority for control commands.

Contact channels use `mode: 'seeder'` and `seeders: [peer]`: each participant
stores encrypted recovery seeds, publishes presence and knows the other seeder
without discovery. Delegate presence, storage, recovery replies and lifecycle
to PrivateMessenger. Keep NIP-65 relay selection and default recovery retention.
Self-chat has no channel; this role policy is specific to one-to-one contacts
and does not define future group-chat behavior.

`message-publication.js` consumes failed delivery reports through their public
`promise`, retaining relay URLs/native errors and inner event ID/kind under
`MESSAGE_NOT_PUBLISHED`. Success requires one accepting relay per outer event,
without waiting for remaining relays. libp2r2p 0.10.26 waits up to 30 seconds
for that first acknowledgement; it no longer fails an unconfirmed send at 3 seconds.
Never log the full messenger result: it
contains plaintext and may include a deletion secret. Relay rejection text must
not be treated as a local signer denial; publication failures stay retryable.
See `docs/private-chats.md` for the diagnostic fields and timeout semantics.

Private-chat console errors use `private-chat-diagnostics.js` to serialize an
allowlist of Error fields, nested aggregate/cause errors and relay/request reports,
with the instance owner. Keep the original Error for stack inspection and the
JSON in the log text for copying. Never serialize full messenger results or
message bodies. Include the top-level `relay` and `operation` supplied by the
library. Published libp2r2p 0.10.27 includes fetch metadata; subscription context
requires the companion update. See `docs/private-chats.md` for that boundary.

## Profile preview and editor

- `/profile/:contactId` reads the existing account person or bundled contacts.
  `/profile/user/edit` is a separate local-draft form with Save and image controls
  disabled. Never publish kind 0 or add verification badges as a side effect of these views.
  Read third-party metadata through the shared cached point-lookup service. Native Share/Copy is functional.
- `profileDetails` normalizes presentation strings: trimmed `name`, then `display_name`,
  with an italic translated absent-name label in the view. Share the complete
  NIP-05 if present, otherwise npub; shortening is display-only. Missing owner
  identity disables sharing. Do not add verification badges. Profile metadata
  is independent of a fixture's local directory label. Real bios are not translated.
- The shared portrait uses existing avatar/media caches and an abortable banner
  task. Missing, invalid or failed covers keep the compact layout; loaded covers
  are 160px with a 96px avatar overlapping by 32px. Do not reserve missing covers.
  Fixture cover bytes are bundled, with no external dependencies.
- Contact controls and pin persist in the owner override list: the `p` label
  merges state letters (`r` removes and wins over `p`; `p` pins; absent, empty
  or unknown letters mean an unpinned contact; letter order never matters),
  CRDT decorations are ignored, removing clears pin and compacts the entry when
  the peer is not followed, and noncontacts cannot pin. The primary user is the
  exception: self membership is always implicit. Persist its pin in this same
  private list as `['p', owner, '', '', 'p']`; unpin omits the entry, never writes
  an empty pin or `r`. The store records the CRDT removal. Self still cannot be
  added/removed as a contact. Demo profiles and demo-build self keep local pin
  simulation. Every edit also compacts removed entries that
  neither the public nor the private kind-3 snapshot follows; while the public
  snapshot is unknown, keep every override. Retained Back/Forward preserves simulation and edit
  drafts; eviction/reload discards them. Key self views by owner to prevent drafts
  or simulation leaking between accounts. Untouched edit fields follow incoming
  account metadata; touched fields preserve drafts without changing account data.
  The editor has one Name input using the same name fallback as the profile.
  Its drafts target `name` only, never `display_name`; an explicitly cleared draft
  stays empty instead of reapplying the metadata fallback.
- Home and chat avatars navigate with `fromHome`/`fromChat`; Edit uses
  `fromProfile`. Back restores the retained origin. Direct profile loads return
  home, direct editor loads return `/profile/user`. Keep the chat header geometry
  unchanged, with a 44px avatar target around its existing 36px picture.
- Bio expansion starts at two lines and adds two per activation, preserving
  whitespace and using normal text weight/style. Hide Show more when exhausted;
  remeasure on width changes and reset on text changes. Share follows the existing
  canShareText/shareText contract with a 1600ms copy check and translated error
  toast; cancellation never copies. Cancel banner work and feedback on teardown.
- `tests/browser/profile.browser.js` covers routing, retained chat drafts, local
  toggles, editing, share/copy/cancel/failure, bio expansion, themes and narrow
  screens in the guarded launcher/Chrome runtime. Test-only account/API controls
  are injected into that disposable build and never shipped.

- Profile identifier rows live in `views/profile/identifiers.js`, sharing a fixed
  icon/value/action grid. Use the Nostr/Lightning/Bitcoin theme color tokens and
  copy the complete value of the selected row; never reuse another row's check.
  Preserve NIP-05 and expose npub separately when both exist. Both use the user
  icon: NIP-05 uses the green accent-text token, npub uses the purple Nostr token.
- `profile-payments.js` maps `lud16`/`lud06` by syntax, without endpoint requests,
  and derives mainnet key-only Taproot addresses through the public scure API.
  Read [the protocol notes](docs/profile-payment-identifiers.md) before changing
  encoding or derivation; the NIP-BC source is a specific draft, not an adopted NIP.
  Lightning editing is a local raw draft plus mutually exclusive lud16/lud06
  draft fields. Invalid input cannot become a payment row. Bitcoin is read-only
  and never comes from kind-0 metadata. No payment or signing APIs are added.

## In-app media viewer

- `/chat/:contactId/media` and `/profile/:contactId/photo` are pathname routes;
  the fragment stores only the selected media ID, not routing. Opening pushes
  one history entry and changing selection replaces that fragment. Back/Close/
  Escape return to the retained origin; direct entry falls back to chat/profile.
- The viewer is the sole full-width route, with a neutral dark surround in both
  themes. It uses available app space and never requests browser fullscreen.
- `conversationMedia` extracts lightweight occurrences from loaded messages;
  its `urlsOnly` mode snapshots direct URLs once per active viewer session.
  Resolved 1063 references use `file:<inner-id>` routes and do not become extras.
  Quotes and download-only direct URLs stay excluded. Repeated sends remain
  distinct; duplicate URLs within a message are one occurrence. Profile photos
  remain isolated and use the avatar cache and deterministic fallback.
- `services/conversation-media.js` owns one reader per active conversation viewer.
  Query/count personal copies in `dm:<peer>` using the SAME exact MIME mirrors
  (`m` -> `o`), never the context-empty catalog. Orphan and download-only 1063s
  qualify. Validate decrypted inners as before; invalid/unreadable items keep a
  counted unavailable slot. No full reference sweep or account-cache population.
- Reader API: `open(id)`, `move(step)`, `refresh()`, `close()`, returning
  `{ current, previous, next, index, total }`. `index` is zero-based, -1 when
  unavailable. `onInvalidate` requests refresh after live additions/deletions;
  closing cancels subscriptions and discards caches, and ignores pending results.
  Changes preserve current ID, then prefer next/previous if it is deleted.
- Metadata pages contain three files, with at most 12 cached descriptors. Ties
  use ID-only queries in batches of 200 with `!ids`; retain at most three active
  timestamp groups, not visited history. This is proportional to the largest
  same-second groups, not a strict byte budget. Count older timestamps and rank
  within the group only at open/refresh; moves advance the known ordinal.
  Order by ascending timestamp, descending wrapper/message ID, then URL slot.
  Do not seek unloaded kind 9s to reconstruct exact message order.
- `helpers/viewer-media.js` centralizes exact MIME values/aliases supported by
  at least one modern browser; never vary the counted set by runtime codec tests.
  Decoder failure keeps the item, Retry and a native download when possible.
  Keep three fixed template keys (slots), never one key per visited file.
  Abort preparations, clear detached image/video sources and release preview
  leases when slots change or routes deactivate. Neighbor videos may acquire
  cached posters only; only the current video receives a playable source.
  Scope native load/error listeners to each source's active lifetime and verify
  actual decoder state before changing slot status; unloaded elements must not
  report readiness/failure for a later item. Retry a failed neighbor once when
  selected (both metadata and bytes), never in an unbounded error loop. Pending
  kind-9 attachments with missing metadata remain loading; re-read the
  selected file on settlement without adding it to the persistent-file count.
  Direct chat media also release sources while inactive, retaining dimensions
  so scroll position and drafts survive. This does not paginate chat messages.
- Horizontal/vertical swipes (50px threshold), arrow keys and visible buttons
  navigate without wrapping. Incoming animation follows the swipe axis and
  honors reduced motion. Preserve native video controls; an explicit expand
  button offers keyboard access. Inactive videos pause and release their src.
  Detach animation effects (effect = null) on completion and cleanup so the
  reused slide does not retain stale inherited visibility. Browser checks
  must verify computed visibility, not only src/naturalWidth/loaded flags.
- The viewer loads original media, not attachment preview thumbnails. Local
  nostr.alt streams remain local; external images use the existing bounded
  cache. Cancel preparation on route exit and show retry for unavailable media.
- Tests: `tests/conversation-media.test.js` and the guarded
  `tests/browser/media-viewer.browser.js`, plus existing profile/attachment
  browser regressions. No separate media catalog is stored. Test drivers stay
  out of published builds.

- Attachment browser assertions must bring newly sent rows near visibility
  after returning from the viewer, before expecting resolved file metadata or
  captions. A saved message alone does not eagerly resolve offscreen references.
  Cold locked routes wait for account availability before opening history;
  assert lock and disabled sending rather than requiring a failed history read.
  Gallery Retry coverage explicitly requests the real history service while
  locked, then attempts its catalog read; no providers or state are substituted.
  Wait for the app's lock notification before asserting disabled Send. A blocked
  click retains the prepared file; unlock sends it without recompression. Do not
  rely on racing the lock notification to manufacture an accepted send failure.
  Scroll fixtures seeded after attachments start beyond the newest observed
  timestamp, since attachment fixtures deliberately include future events. Keep
  the intended 25-row reload cohort independent of earlier scenario ordering.
  Sample initial scroll gaps after the rendering turn: rAF precedes the
  ResizeObserver compensation and can observe intermediate, unpainted layout.
  Attachment deletion after an ordering/reload scenario pages through real
  history to find a catalog-backed message; the newest 25 rows may be text only.

### Incremental self-chat history

Uses libp2r2p 0.10.19 and the launcher's typed event-store subscriptions. Opening
uses a single `initial: true, limit: 25` kind-9 wrapper subscription. Each arriving
copy enters the queue (four concurrent decryptions) as soon as retained-ID
revalidation finishes, without waiting for `eose`. Progress updates are coalesced
per animation frame, including during older-page reads, with a final flush at
page completion. Initial readiness still waits for `eose` and all initial work;
failures surface even before `eose`. Older
pages of 25 use inclusive `until` plus `!ids` at the boundary timestamp, so
same-second groups are not skipped. Presentation still sorts inner timestamps
and IDs; a later page can interleave within a tied group. Older live backfills
only reopen history availability. Page failures preserve the cursor and offer
Retry without blocking Send. Recovery revalidates retained wrappers in bounded
queries and reconciles the recent snapshot; kind-5 live registration comes first.

The active chat requests another page near the top, preserving its visible
anchor through the existing viewport controller. Visited pages remain in memory:
this is pagination, not virtualization. Timeline reference/media preparation starts near
visibility; home sorts from independent latest-message summaries and can prefetch
visible chats' first pages/reference metadata and up to five local media previews;
the media viewer still pages 1063
independently and snapshots URL
extras only from loaded messages. Draft, reply and outbox survive retained routes.

The browser history fixture holds UI pagination at the account method boundary
to assert the initial 25 copies and release exactly one real older page. Capture
the anchor after scroll/render geometry settles, before releasing that page;
allowing automatic prefetch during these assertions makes them timing-dependent.
Restore the method on teardown; do not replace signer or storage providers.

## Private media transport

- `views/chat/transfer-control.js` shares upload/download actions and progress.
  Preview media uses a centered translucent circle with a determinate ring or
  indeterminate spinner; other files use an icon before the linear progress.
  Initial/`checking` states render no transfer control. `media-transfer-presentation.js`
  adapts the public coordinator/storage callbacks: verified local reads stay
  checking until a missing chunk is observed; no timer heuristic or persisted
  availability flag. Complete local files never display download
  progress on reopening. The automatic size gate exposes an idle action only
  after local checking confirms missing bytes. `private-chats.js` checks local
  originals before waiting for contact membership or session configuration.
  `local-media.js` consumes the public event-store chunk adapter's verified stream
  with two concurrent readers and shares in-flight checks across consumers. Keep
  only 128 verified descriptors in session memory, never file bytes or a persisted
  availability flag. Only missing bytes wait for remote authorization/readiness.
  Storage/proof errors remain errors; cancelled consumers cannot release another
  reader's work. The guarded contact-readiness test must render cached photo/video
  originals, open both viewers and download a PDF while transport stays blocked.
  `private-media.js` reports completion even when a cached-file read emits no
  transfer notification, and exposes failures before coordinator startup to Retry.
  Preserve coordinator validation and never infer availability from metadata.
  Busy transfers cancel, errors retry, paused/cancelled downloads can restart,
  and completion removes the control. Keep keyboard/pointer events inside the
  action, translated accessible labels, and reduced-motion support. Pending
  upload cancellation uses the existing message deletion/outbox cancellation.
  `tests/browser/animated-attachments.browser.js` includes controlled transfer
  notifications over real local nfiles to verify the original-image upgrade.

- All original and thumbnail chunks use `dm:media:<root>` signers; no file bytes
  on the ordinary dm. Requests use dm, replies the file channel. Publish all bytes
  before announcements. Use `private-messenger/file`, never duplicate recovery.
- Automatic original downloads stop at 1 MiB; thumbnails at 51,000 bytes. Large
  or unknown originals require action. All entry points use private-media.js;
  previews cannot fetch an original to bypass that policy. Keep native downloads.
- `zillion:downloads:<owner>:idb-queue` stores opaque IDs and encrypted manual
  intent (scope zillion:downloads, kind 9). Remove on completion/cancel and retry
  after readiness; retain partial chunks. Resolved references carry mediaPeer
  only as presentation context; wireEvent must strip it.
- Router p migration requires coordinated libp2r2p 0.11 consumers. Group channels
  remain out of scope; paired-device recovery records use eventStore adapters.

- File seeder authorization is explicit: authorize each outbox file/thumbnail
  for its recipient using the stable main event timestamp before publication.
  Never grant access because a root exists locally or a request names it.
  File replies may carry `irfsChunk_v1`; save reconstructed chunks as owner
  templates, without copying announcer identity. No legacy file-seed migration.

## Shared private-session persistence

- libp2r2p 0.11.1 owns the reusable private-message session and event-store
  adapters. private-chats.js only connects account state, media presentation,
  existing encrypted outbox/download-intent storage and callbacks.
- Seeds and grants live as immutable 30078 personal copies in context ''.
  Revocation uses private kind 5. Do not copy them into the former local seed
  catalog, pin IRFS roots with grants, or renew timestamps after sync/retry.
- Preserve existing zillion outbox/download database names and encryption scopes;
  extraction is not a pending-work migration. No legacy file-seed migration.
- libp2r2p 0.12.17 coalesces inbox types by resolver/`D` first, then Nostr address
  or event ID within channel and type. Signed full events outrank direct rumors
  for the same ID; replaceable/addressable versions follow NIP-01 and hearsay
  cannot displace direct/signed state. The event store remains the complete copy.
- Zillion does not send delivery priority. The vault derives `normal`, `lower`
  and `lowest` from the stored wrapper kind/context and only permits remote
  payloads to lower their own class. Keep self-chat and image metadata in their
  existing non-empty `dm:` contexts; do not add app priority fields or APIs.
- The 0.12.17 session coalesces simultaneous channel-watch rebuilds and defers
  cold bulk history to the recent six-hour tail. A chat/home priority request
  still schedules the normal foreground recovery workflow. Keep the existing
  `account.prioritizeRange` calls and local conversation summaries; do not make
  restored home rows wait for bulk history.

## Send failure feedback

- `use-send-feedback.js` owns a non-reactive set of user-initiated sends/retries
  per chat route. Subscribe to the account's live error bus only while that exact
  `z-route-page` is active; clear attempts on deactivation/unmount. Recheck
  `isActive$` at notification time. Never infer eligibility from a pathname or
  from persisted `status: error`; returning to a route must not replay errors.
- Root-owned account subscriptions forward preparation errors and the session's
  `onSendError(error, { id, peer })` callback from the published libp2r2p,
  resolved from npm in the lockfile. The ID identifies the main outbox item even
  for quote/file/chunk failures. Preserve
  native console diagnostics and keep send errors separate from history errors.
  No native error object or relay diagnostic is persisted in a UI store.
- `send-failure.js` recognizes exact application codes and NIP-01/NIP-42 relay
  prefixes. Unknown/mixed responses use generic guidance; relay `blocked` must
  never imply the peer blocked the sender or that signer access was denied.
  Cancellations remain silent. Do not add authentication, retry or routing policy
  to this presentation layer. Stable translated toast callbacks deduplicate
  equal guidance and follow locale changes in all eleven supported languages.
- `tests/send-feedback.test.js` covers classification and intent ownership.
  `tests/browser/send-feedback.browser.js` uses the real launcher/vault and a
  controlled relay boundary to check active sends, explicit retry, retained
  inactive routes, Back, replacement history entries, locale changes and success.

- The published libp2r2p owns recipient relay replacement.
  Keep this policy out of Zillion: send/retry feedback consumes only final
  `onSendError` notifications, after eligible read alternatives are exhausted.
  Intermediate/offline attempts stay pending; account availability remains the
  signer's authority. Preserve route-instance guards throughout all attempts.
- The expanded send-feedback browser scenario seeds a signed NIP-65 list and
  exercises five refused relays, replacement success, unchanged outer IDs and
  at most two recipient relays per publication. Only relay/probe boundaries are
  controlled; signer, event-store and route behavior remain real. Validate against
  the published libp2r2p, resolved from npm in the production lockfile; do not
  substitute a local tarball or sibling source imports.

- `private-chats.js` configures `fallbackRelays` with `wss://relay.44billion.net`
  (callers can override the list, including `[]`). Primary selection, classified
  retries, connectivity checks and fallback receive routing belong to libp2r2p.
  Do not fix `relays`/`sendRelays` or modify public NIP-65 metadata for this default.
  The published libp2r2p also supports explicit primary lists and
  multi-recipient automatic/`relayToReceivers` routing, preserving encrypted
  recipient subsets and requiring publication coverage for each member.
- The send-feedback browser scenario gives the owner a NIP-65 read relay distinct
  from the fallback, verifies both are watched, exhausts all five recipient read
  relays before fallback publication when refusals arrive immediately, and checks
  that no public `p` tag is added. Silent primaries yield to fallback after 3s.
  Fallback acceptance keeps the bubble successful and quiet; fallback refusal is
  required before relay-failure feedback. The real vault and event-store remain
  active. Validation uses the published npm release recorded in
  `package-lock.json`, including its multi-recipient fallback support.


## Shared public profile recovery

- The coordinated 0.11.17 library owns failure-aware live-reader recovery.
  Dependency-only upgrades must preserve this account profile policy and contact
  UI, and pass profile/contact browser regressions against the installed release.

- `services/profiles.js` owns one coordinator per account, attached once by
  `useInitProfiles`. Contacts reconcile retained interests; searches, routes and
  avatars release their own interests. All consumers share local reads, signed
  metadata and four remote slots. Local reads never wait for remote admission.
- Keep native runtime state in the service, not reactive stores. Avatars use
  `observeProfile`; never restore per-avatar relay requests, local queries or
  connectivity listeners for metadata. `localOnly` and the owner's identity
  cannot create remote work. One kind-0 event-store subscription distributes
  local updates, including the owner's profile.
- `relay-read.js` owns app read policy for profiles and the missing public contact
  list. Consume public libp2r2p diagnostics/predicates; do not parse relay prose
  or import internal library paths. Keep refusals scoped by phase and lookup,
  preserve partial/native diagnostics and shared absolute relay cooldowns, and
  pass `rateLimitRetries: 0` to event and discovery reads so this scheduler owns
  rate-limit retry timing.
- Retry transient failures at 1, 2, 4... seconds capped at five minutes. A confirmed
  offline failure spends no backoff step; wait for `onOnline` rather than adding
  a connectivity polling loop. Relative millisecond or absolute `@` timestamp `params` are normalized by the library:
  wait until max(local backoff deadline, relay retryAt), never sum or restart them.
- Empty kind-0 lookups wait five minutes. Successful profiles revalidate on demand
  or reconnection only after five minutes; a valid nameless object is success.
  Missing kind-3 lists retain exponential empty-result recovery. Keep a fetched
  kind-3 event after a storage failure so explicit recovery only repeats its write.
- Do not cache a failed promise forever or reset backoff/refusals on avatar
  remounts, contact pin changes or online notifications. Release only the departing
  consumer's interest; root close aborts all work and rejects stale completions.
  Relay success survives local storage failure. Profile ordering and original
  event signatures remain authoritative; no migration or persisted retry state.
- `profile-coordinator.test.js` and `relay-read.test.js` use controlled time and
  connectivity. `profile-recovery.browser.js` exercises real launcher/vault
  storage and app components, with only remote relay/probe/image boundaries
  controlled, including rate-limit wire frames, name ordering and avatar recovery.

- Keep recovery based on public native failure diagnostics and absolute `retryAt`.
  Optional Nostr temporal advice does not establish origin or retry eligibility.
  Do not add per-avatar transport work, custom WebSocket metadata or app-level
  parsing for the launcher extension.

## Initial home contact order

- `services/contact-order.js` owns an account-scoped order ledger and a single
  startup cohort from the first nonempty, locally loaded contact list.
  `contact-order-cache.js` restores one encrypted snapshot from
  `zillion:contact-order:v1:<owner>:idb-queue`; it contains only `owner` and
  ordered IDs, never names or pins. Hydration filters removed peers, preserves
  `user`, appends new contacts and paints before profile reads finish.
  Without a valid snapshot, seed alphabetically from shared local profile
  snapshots and petnames, keeping self visible. Persist the visible stabilized
  order with a 250ms debounce and pagehide flush. Preserve pinned priority in
  both stages. The 30s remote-name freeze still gates the transition to live
  alphabetical ordering; late local results cannot reseed the ledger. Demo
  ordering stays immediate.
- `profiles.js` coalesces same-turn local reads in author batches of at most 64
  with a 200-result limit. Select the preferred kind-0 per author and treat a
  miss in an unsaturated response as final for that snapshot. Split only missing
  authors when a response saturates. Local profile batching must not serialize
  remote refreshes or change `ready`, `initialReady` and `localReady` semantics.
  Remote admission prioritizes entries without a resolved local profile ahead of
  background refreshes for locally cached peers so missing contacts do not stall
  initial ordering behind cached refreshes.
- `profiles.js` exposes `initialReady` separately from ordinary `ready`: memory
  or valid local metadata resolves it before remote refresh; the first query
  outcome/offline also resolves it regardless of success or usable name. Reuse
  existing retained interests/local reads, never start strip-owned profile IO.
- `retain`/`observeProfile` also expose `localReady`, which returns the original
  shared local result (including null for a miss/error), independently of remote
  readiness or a newer in-memory profile. Own metadata participates only in this
  local preparation; never add the owner to contact membership or remote work.
- Contact removals and petnames release pending members; additions do not extend
  the cohort. Route remounts do not reset the gate. Account teardown clears timers,
  retained interests and stale completions. `contactsOwner$` fences membership
  while the account generation changes. Keep native maps/promises out of stores.
- `retain`/`observeProfile` accept internal `onInitialState({ pending })`, notified
  immediately and on changes. Local-only avatars observe contact-owned first
  lookups without retaining remote work. Known metadata, a first query outcome
  or offline settles the initial state; retries/revalidation never reopen it.
  Preserve the separate local-only `ready`/`initialReady` promise contracts.
- Establish contact interests and reconcile the order before publishing contact
  membership for rendering, so no peer frame exposes arbitrary arrival order;
  reuse the same retained map for reactive reconciliation and teardown. A local
  miss must not prematurely end an avatar's existing shared first lookup.
  Reactive reconciliation requires matching `contactsOwner$` and loaded local
  membership: intermediate owner/list publications must not release interests
  or remove startup cohort members. Account teardown owns that cleanup.
- Release the four remote slots and ordinary readiness before profile persistence.
  Check `eventStore.add` results for `ok: false`, preserving message/code/cause.
  Keep received metadata in memory after storage refusal; do not retry its relay
  query or convert public signed kind-0 events into personal copies.
- Controlled coordinator/order tests cover partial cache, local deadlines,
  local/remote races, own names, cache, timeout, empty/error/offline,
  nameless metadata, persistence delay/quota, additions/removals and teardown.
  The protected profile-recovery browser scenario covers the initial cached
  order, later reactive sorting, original cache events, partially cached reload
  with held remote reads, first peer frames and retained navigation.

## Initial avatar presentation

- `services/avatar-presentation.js` owns one initial visual budget per account
  avatar identity: at most twenty-two seconds for `(max-width: 718px)`, otherwise
  ten seconds across profile and image preparation, with no minimum delay. Select
  the budget at the identity's first retain; resize/orientation changes and remounts
  preserve its absolute deadline. Keep the existing opacity pulse until a decoded
  photo or a definitive fallback, never using empty profile object truthiness as readiness.
  The visual timeout does not cancel shared metadata IO or image preparation.
- Once a photo or DiceBear appears, never reopen the pulse for metadata updates,
  reconnects or retries. Preserve the previous photo while a candidate decodes;
  failures keep it, but explicit picture removal switches to DiceBear. A late
  photo replaces DiceBear without animation. Pubkey changes reset the visual
  generation and must reject stale callbacks; unmount clears timers/tasks.
- `services/avatars.js` owns one image coordinator per account, initialized by
  `useInitAvatars` in the stable root. `account.avatarStates$` publishes only
  serializable visual state/URLs/resource tokens. Source strings, controllers,
  promises, maps and native drawables live in the raw service, outside stores.
  Consumers retain/update/release interest, never instantiate another service.
- Share local reads and preparations by URL, with four preparation slots. Cache
  reads bypass occupied remote slots; the internal `cached` resolve option avoids
  reading the same row twice after a miss. One account-owned online listener
  resumes failed sources. Releasing one consumer preserves work for others;
  the last release aborts unwanted work and stops its initial timer. Remounts
  preserve the original deadline and already completed fallback/photo state.
- Image attempts use 30 seconds for identities first retained at widths up to
  718px, otherwise 15 seconds. Freeze this budget independently of the 22/10-
  second visual deadline. Pass it through cache preparation and DOM candidate
  decode; `preparationSignal`/`resolveImage` keep 15 seconds for other media.
- Failed image sources automatically retry twice, after 1 and 4 seconds, sharing
  each attempt by URL and checking saved bytes first. Metadata updates and new
  consumers cannot bypass a pending retry; ordinary metadata updates cannot
  restart exhausted background work.
  An explicit remount after exhaustion or online recovery may start a new cycle.
  Last release, URL removal, eviction and account teardown cancel unwanted retries.
  Retain the fallback/last photo throughout recovery, without another pulse.
- DOM candidate rejections are scoped to the retaining consumer. Keep the shared
  candidate while another mounted consumer can still decode it; any valid
  confirmation presents the photo everywhere. Retry only after all remaining
  consumers failed, including when the last pending consumer releases interest
  or changes to another URL.
  Attempt tokens reject stale confirmations/rejections after replacement.
- Keep the last valid photo by identity while a replacement prepares/fails.
  Metadata timestamp/lowest-id ordering fences stale consumers; explicit removal
  clears all presentations. Already confirmed readable bytes render immediately
  on another screen without a new shimmer or cache/network read. Source tokens
  include the service generation, so old confirmations cannot update a new account.
- Idle sources use LRU with an estimated 32 MiB budget (source characters plus
  decoded dimensions) and at most 256 idle descriptors. Active views pin the
  sources they already need, including the old photo during replacement. This
  is not a hard limit on all browser RAM/active DOM resources. Teardown clears
  resources, queues, timers and listeners; it never deletes the persistent cache.
- Contact-directory rows use native `useTask({ when: 'visible' })` with the
  route's `scrollRoot$` and `152px 0px` margin, mounting avatars once near the
  viewport. Names, search and ordering remain fully reactive for every row.
  Home keeps its existing horizontal visibility deferral. Demo identities use
  their person id when no pubkey exists, avoiding collisions between portraits.
- Candidates use the existing avatar byte cache and an invisible DOM image.
  Confirm load/decode even for cached data URLs before replacing the displayed
  source. Key each candidate by its preparation attempt so queued events from
  an obsolete DOM image cannot reject its successor. Keep `profile`,
  `profileCache`, `localOnly`, demo portraits and the
  no-identity icon. The owner remains local-only; no per-avatar metadata queries
  or store subscriptions. Signed remote metadata still survives storage failure
  in shared memory, without personal copies or extra relay queries.
- A native CORS fallback keeps its already decoded drawable for live reuse. If
  another native DOM load fails, draw the last known pixels in a local canvas;
  never export/persist a tainted canvas or equate a URL with offline bytes. That
  fallback is a still last-known photo; normal native loads retain their behavior.
- Controlled presentation/coordinator tests cover the desktop/mobile budgets,
  first-outcome readiness, local-only observation, retries, stale results and
  teardown. The protected profile-recovery browser fixture covers real contact
  and own-profile transitions with held metadata/HTTP bytes, replacement failure,
  explicit removal and late success without renewed pulse.
- `avatars.test.js` covers deduplication, local-read admission, cancellation,
  idle budgets, bounded automatic retries, independent DOM failures, mobile
  image deadlines, stale generations/metadata and native drawables. The guarded
  `avatar-recovery.browser.js` validates all three real home portraits recovering
  without navigation, independent candidate decodes, cached retry without HTTP,
  and a mobile request surviving 21 seconds, using the real launcher and vault.
  The guarded
  `shared-avatars.browser.js` reproduces real FIFO eviction with the remote
  image server unavailable, confirms home/directory reuse without extra kind-0
  or HTTP reads, and tests viewport deferral, retained navigation and native CORS.

## Messenger pause diagnostics

- Consume libp2r2p's session-owned pause recovery, not an app retry loop. Preserve
  `pauseReasons` in copyable console diagnostics and nested causes, never outbox
  metadata. Root account availability remains authoritative for signer access.
- Remote work parks during observed pauses and wakes immediately on release.
  `session-storage` is distinct from internal messenger storage/capacity pauses;
  retry the actual save and ACK before release. Self-chat/personal writes remain
  independent, and historical recovery does not gate text publication.
- User-authored text, replies and all attachment/chunk events pass
  `allowCapacityEgress: true` to the private-session outbox. User-requested
  deletion envelopes do the same. This opt-in persists through retry/reload and
  applies only when `capacity` is the sole messenger pause reason. Never apply
  it to protocol control, presence, recovery or background synchronization
  traffic. Network, signer, storage, session-storage and compound pauses remain
  authoritative.
- Repeated `AbortError` cancellations are aggregated by libp2r2p as
  `PRIVATE_MESSENGER_CANCELLED` once per 30-second window. Preserve safe pause
  reasons and suppressed counts; do not treat the count as distinct lost messages.
  Capacity summaries may include bounded inner-message codes such as
  `nostrDbSync_push_kpkr` without payloads or identities.

## Early message fallback

- One root-owned session/messenger serves every contact. Navigation calls
  `preparePeer`; the library also promotes sends/retries/downloads. Keep the
  four-preparation limit (three background slots) inside the library, with local
  readiness as default. Account generations and contact revisions are distinct;
  contact reconciliation must not cause signer pauses or repeat healthy channels.
- Local-ready initialization allows deliveries before background work settles.
  Preserve root callback ownership, account fences and persistence before publish.
  The protected local-readiness browser test reloads with persisted contacts while
  locked, unlocks through the real vault and sends while remote history is delayed.
  Observe timing without replacing signer, event store or the account coordinator.

- `private-chats.js` defaults `fallbackDelayMs` to 3000, forwarding explicit null
  unchanged for sequential fallback. Keep this routing in libp2r2p 0.11.20, not
  UI tasks. Pass monotonic attemptStartedAt from send() through the session;
  preparation consumes the initial text attempt's budget. Retries/reloads and
  each upload chunk receive fresh budgets; timestamps never enter persistence.
  Primary attempts remain live
  and fast primary acceptance avoids fallback. Honor connectivity, exclusions,
  cooldowns and complete encrypted recipient coverage without public new tags.
- The browser send fixture controls only transport/remote probes, measures the
  fallback from the send click and preserves real signer/store/route behavior.
  It reuses the feedback fixture in a separate guarded browser unit to stay within
  3 GiB; compare the fallback start with max(click + 3000, envelope ready).
  Use the installed release, maintain quiet intermediate outcomes, and validate
  cancellation, same-ID bytes and pending outbox recovery under the 3 GiB runner.

- Native touch drags in the contacts browser regression are paced between input
  frames so Chrome can begin scrolling before touchEnd. Do not force scrollLeft
  or change the strip's production ordering/snap logic to satisfy the test.

- The private-only chat browser phase confirms connectivity through controlled
  HTTP probe responses before testing exhausted remote publications. Offline
  scenarios retain blocked probes and expect parked pending outbox entries,
  rather than a final relay failure. Keep the actual shared monitor active.

## Prepared relay package validation

The 0.11.20 patch scopes connection cooldowns by EVENT/AUTH/REQ/COUNT. Keep temporal
parsing in the library; profile recovery consumes normalized retryAt. Before
publication, test the exact prepared tarball through public imports. Final
lockfiles use npm URLs and its actual integrity; publish that same archive.


## Expedited network detection

- libp2r2p owns the runtime-only 30s urgent window after a new remote send/manual
  retry, one shared subscription and automatic pause ownership. Do not add app
  polling or renew urgency from chunks, recovery, reload or automatic retries.
- Development performance traces accept bounded probe reason/state and remaining
  window fields alongside event IDs and durations. Production retains no traces.
  Connectivity detection is separate from relay cooldown, first ACK and the bubble.

## Confirmed messages with pending local persistence

The 0.11.27 session exposes localPersistence pending/saved/failed separately from
relay-confirmed saved status. Keep confirmed bubbles monotonic through snapshots
and reload until local storage catches up. A persistent conversation notice is
shown only for actual local failures of confirmed remote messages. Retry directly
uses delivery.retry for those entries, bypassing send feedback and network urgency;
check owner, peer, active route and account readiness. Translate in all locales.
The self-chat still confirms only at its local commit. No database or wrapper changes.
