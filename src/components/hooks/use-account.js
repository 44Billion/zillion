import { localPersistenceFailures } from '#services/local-persistence.js'
import { createConversationPrefetch } from '#services/conversation-prefetch.js'
import { createChatWorkers } from '#services/chat-history.js'
import { createConversationSummaries } from '#services/conversation-summaries.js'
import { createHomeStartup } from '#services/home-startup.js'
import { createContacts } from '#services/contacts.js'
import { createPrivateChats } from '#services/private-chats.js'
import { createReadState, createUnreadCounter, selectReadStatePeers } from '#services/read-state.js'
import { privateChatDiagnostic } from '#services/private-chat-diagnostics.js'
import { demoPeople, demoEnabled } from '#services/demo.js'
import { onOnline } from 'libp2r2p/network'
import { useGlobalStore, useMemo, useStore, useTask } from '#f'
import { createSelfChat, createChat } from '#services/self-chat.js'
import { createProfiles, attachProfiles, observeProfile } from '#services/profiles.js'
import { createContactOrder, orderHomeContacts } from '#services/contact-order.js'
import { createContactOrderCache } from '#services/contact-order-cache.js'
import { contactName, encodeNpub, profileName } from '#helpers/profile-presentation.js'
import avatarCache from '#services/avatar-cache.js'
import { createAvatars, attachAvatars } from '#services/avatars.js'
import { hasContentKeyMethods, isAccountAvailable } from '#helpers/account-availability.js'
import { dynamicContentKeySigner } from '#services/messenger-signer.js'
import { createConversationOrder } from '#services/conversation-order.js'
import { latestConversationMessage } from '#helpers/conversation-preview.js'

const demoPeopleById = new Map(demoPeople.map(person => [person.id, person]))

export function useAccount () {
  return useGlobalStore('zillion-account', () => ({
    pubkey$: null, profile$: null, messages$: [], error$: null, ready$: false, historyLoaded$: false, historyState$: 'loading',
    retry$: 0, older$: { loading: false, error: null, hasOlder: false }, newer$: { loading: false, error: null, hasNewer: false },
    // Inner events resolved from kind-9 references, keyed by event id.
    outbox$: [], references$: {}, directory$: {}, avatarStates$: {}, contacts$: [], contactsOwner$: null, selfPinned$: false, contactOrder$: { ids: [], alphabetical: false }, contactsState$: 'loading', conversations$: {}, summaries$: {}, conversationOrder$: { ids: [], live: false }, readAnchors$: {}, unread$: {}, signerState$: null, recovery$: 0,
    contactsByPubkey$ () {
      const map = {}
      for (const contact of this.contacts$()) map[contact.pubkey] = contact
      return map
    },
    people$ () {
      return [...this.contacts$().map(contact => this.personFor(contact.pubkey)), ...demoPeople]
    },
    personFor (id) {
      if (id === 'user' || id === this.pubkey$()) return this.person$()
      const fixture = demoPeopleById.get(id)
      if (fixture) return fixture
      if (!/^[0-9a-f]{64}$/.test(id || '')) return null
      const profile = this.directory$()[id] || {}
      const contactsByPubkey = this.contactsByPubkey$()
      const contact = Object.hasOwn(contactsByPubkey, id) ? contactsByPubkey[id] : undefined
      const npub = encodeNpub(id)
      const name = contactName(profile, contact?.petname, npub)
      return { id, pubkey: id, profile, npub, nip05: profile.nip05 || '', name, shortName: name, saved: !!contact, pinned: !!contact?.pinned, unread: this.unread$()[id] ?? 0 }
    },
    person$ () {
      const profile = this.profile$()
      const state = this.signerState$()
      const isDefaultUser = state?.pubkey === this.pubkey$() && state.isDefaultUser === true
      return { id: 'user', self: true, isDefaultUser, pubkey: this.pubkey$(), profile: profile ?? {}, name: profileName(profile), shortName: profileName(profile), pinned: this.contactsOwner$() === this.pubkey$() && this.selfPinned$(), unread: 0 }
    }
  }))
}

// Mounted once at the app root; retained routes only read these signals.
export function useInitAccount () {
  const account = useAccount()
  const sendErrors = useMemo(() => new Set())
  account.observeSendErrors = listener => { sendErrors.add(listener); return () => sendErrors.delete(listener) }
  account.reportSendError = (error, attempt) => { for (const listener of sendErrors) listener(error, attempt) }
  useTask(({ cleanup }) => cleanup(() => sendErrors.clear()))
  const queue = useMemo(() => ({ run: createChatWorkers(), foreground: null, opened: new Set() }))
  useInitAvatars(account)
  useInitProfiles(account)
  useInitConversationSummaries(account)
  useInitPrivateChats(account, queue)
  useInitConversationOrder(account)
  useInitReadState(account, queue)
  const runtime = useMemo(() => ({ chat: null, opened: false }))
  useInitConversationPrefetch(account, queue, runtime)
  account.openSelfConversation = () => {
    account.releaseHomeStartup()
    runtime.opened = true
    account.focusConversation(account.pubkey$())
    account.prefetchContentKeys(account.pubkey$())
    return runtime.chat ? runtime.chat.ensureStarted(account.summaries$()[account.pubkey$()]) : account.recover()
  }
  account.send = (content, replyTo, attachment) => {
    if (!runtime.chat) throw new Error('Account unavailable')
    return runtime.chat.send(content, replyTo, attachment)
  }
  account.retryMessage = id => runtime.chat?.retry(id)
  account.deleteMessage = id => runtime.chat?.deleteMessage(id) ?? Promise.resolve(false)
  account.resolveReference = reference => runtime.chat?.resolveReference(reference) ?? null
  account.createMediaReader = options => {
    if (!runtime.chat) throw new Error('Account unavailable')
    return runtime.chat.createMediaReader(options)
  }
  account.readFiles = options => runtime.chat?.readFiles(options) ?? Promise.resolve([])
  account.loadOlder = () => runtime.chat?.loadOlder() ?? Promise.resolve(false)
  account.loadNewer = () => runtime.chat?.loadNewer() ?? Promise.resolve(false)
  account.recover = () => runtime.recover?.() ?? Promise.resolve(false)
  useTask(({ cleanup }) => {
    let closed = false
    let identity = null
    let recovery
    const report = error => { if (!closed) account.error$(error.message || String(error)) }
    runtime.recover = () => {
      if (closed) return Promise.resolve(false)
      if (recovery) return recovery
      account.error$(null)
      account.historyState$('loading')
      recovery = (async () => {
        try {
          const pubkey = await window.nostr.peekPublicKey()
          if (closed) return false
          if (!/^[0-9a-f]{64}$/.test(pubkey || '')) throw new Error('Account unavailable')
          if (identity !== pubkey) {
            runtime.chat?.close(); runtime.chat = null
            identity = pubkey
            account.messages$([]); account.profile$(null); account.historyLoaded$(false); account.references$({})
          }
          account.pubkey$(pubkey)
          const eventStore = window.napp.eventStore
          if (!(await eventStore.supports()).includes('subscribe:initial')) throw new Error('Launcher update required for initial event-store subscriptions')
          if (closed) return false
          if (!runtime.chat) {
            runtime.chat = createSelfChat({
              pubkey, eventStore, signer: window.nostr, workers: work => queue.run(work, () => queue.foreground === pubkey ? 1 : 0), transport: demoEnabled ? undefined : { enqueue: options => account.delivery().enqueue(options), cancel: id => account.delivery().cancel(id), retry: id => account.delivery().retry(id) }, onMessages: account.messages$, onError: report, onSendError: account.reportSendError,
              onReference: (id, event) => { if (!closed) account.references$({ ...account.references$(), [id]: event }) },
              onDelete: ids => {
                if (closed) return
                const removed = new Set(ids)
                account.messages$(list => list.filter(message => !removed.has(message.id)))
              },
              onInitialLoad: () => { if (!closed) account.historyLoaded$(true) },
              onOlderState: account.older$,
              onNewerState: account.newer$,
              onHistoryState: state => { if (!closed) account.historyState$(state) }
            })
          }
          runtime.chat.applyOutbox(account.outbox$())
          account.ready$(true)
          return runtime.opened ? await runtime.chat.start(account.summaries$()[pubkey]) : true
        } catch (error) {
          if (!closed) { account.historyState$('unavailable'); account.ready$(true); report(error) }
          return false
        }
      })().finally(() => { recovery = null })
      return recovery
    }
    cleanup(() => {
      closed = true
      runtime.chat?.close(); runtime.chat = null
      runtime.recover = null
    })
  })
  useTask(({ track }) => { const entries = track(() => account.outbox$()); if (!demoEnabled) runtime.chat?.applyOutbox(entries) })
  // Retry the read session without tearing down the account or its outbox.
  useTask(({ track }) => { track(() => account.retry$()); account.recover() })
}

function useInitConversationSummaries (account) {
  const runtime = useMemo(() => ({ summaries: null, recovery: -1 }))
  const startup = useMemo(() => createHomeStartup({
    prepare: () => runtime.summaries?.prepare(),
    onError: error => console.warn('Could not prepare home conversations', error)
  }))
  account.prepareConversationSummaries = () => startup.start()
  account.deferHomeStartup = (key, work) => startup.defer(key, work)
  account.releaseHomeStartup = () => startup.release()
  account.homeConversationPresented = () => startup.presented()
  account.suspendConversationSummaries = () => { startup.pause(); runtime.summaries?.suspend() }
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner) return
    const summaries = createConversationSummaries({
      pubkey: owner, signer: window.nostr, eventStore: window.napp.eventStore,
      onRestore: records => {
        if (Object.values(records).some(record => record.event)) startup.expectRows()
        account.summaries$(previous => ({ ...previous, ...records }))
      },
      onChange: (peer, summary) => account.summaries$(previous => {
        const next = { ...previous }
        if (summary) next[peer] = summary
        else delete next[peer]
        return next
      }),
      onError: error => console.warn('Could not load conversation preview', error)
    })
    runtime.summaries = summaries
    runtime.recovery = -1
    const flush = () => summaries.flush().catch(error => console.warn('Could not cache conversation previews', error))
    const hidden = () => { if (document.hidden) flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    cleanup(() => {
      startup.pause()
      window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', hidden)
      summaries.close().catch(error => console.warn('Could not close conversation previews', error))
      runtime.summaries = null; account.summaries$({})
    })
  })
  useTask(({ track }) => {
    const [owner, ready, contactsOwner, contacts, state, signer, recovery] = track(() => [account.pubkey$(), account.ready$(), account.contactsOwner$(), account.contacts$(), account.contactsState$(), account.signerState$(), account.recovery$()])
    if (!owner || !ready || !runtime.summaries || contactsOwner !== owner || state !== 'loaded' || !isAccountAvailable(signer)) return
    const peers = contacts.map(contact => contact.pubkey)
    let recovering = false
    if (runtime.recovery !== recovery) {
      if (runtime.recovery >= 0) { recovering = true; runtime.summaries.recover(peers).catch(() => {}) }
      runtime.recovery = recovery
    }
    if (!recovering) runtime.summaries.setPeers(peers).catch(() => {})
    // setPeers adopts prepared records before the priority gate yields a frame.
    startup.ready()
  })
}

function useInitConversationOrder (account) {
  const runtime = useMemo(() => ({ order: null }))
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner) return
    const order = createConversationOrder({ onChange: account.conversationOrder$ })
    runtime.order = order
    cleanup(() => { order.close(); runtime.order = null; account.conversationOrder$({ ids: [], live: false }) })
  })
  useTask(({ track }) => {
    const [owner, contactsOwner, state, contacts, summaries, conversations, self] = track(() => [account.pubkey$(), account.contactsOwner$(), account.contactsState$(), account.contacts$(), account.summaries$(), account.conversations$(), account.messages$()])
    if (!owner || contactsOwner !== owner || state !== 'loaded') return
    const peers = [owner, ...contacts.map(contact => contact.pubkey)]
    const rows = peers.map(peer => {
      const event = latestConversationMessage(summaries[peer], peer === owner ? self : conversations[peer]?.messages)
      return { contact: { pubkey: peer }, lastMessageAt: event ? new Date(event.created_at * 1000).toISOString() : '' }
    }).filter(row => row.lastMessageAt || row.contact.pubkey === owner).toSorted((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    runtime.order?.reconcile(rows, summaries)
  })
}

// Read anchors are account-scoped: one subscription per contact with a known
// conversation feeds both the home badges and the anchored chat opens. Counts
// cap at the badge limit.
function useInitReadState (account, queue) {
  const runtime = useMemo(() => ({ reads: null, counter: null, counts: new Map(), queue: null, version: 0, peersKey: null }))
  account.ensureReadAnchor = peer => runtime.reads?.ensure(peer) ?? Promise.resolve(false)
  account.readAnchor = peer => runtime.reads?.anchor(peer) ?? null
  account.advanceReadAnchor = (peer, anchor) => runtime.reads?.advance(peer, anchor)
  account.flushReadState = peer => runtime.reads?.flush(peer) ?? Promise.resolve()
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner || demoEnabled) return
    runtime.version++
    runtime.peersKey = null
    const reads = createReadState({
      pubkey: owner, signer: window.nostr, eventStore: window.napp.eventStore,
      onChange: (peer, anchor) => account.readAnchors$(previous => ({ ...previous, [peer]: anchor })),
      onError: error => console.warn('Could not persist read state', error)
    })
    runtime.reads = reads
    runtime.counter = createUnreadCounter({ pubkey: owner, signer: window.nostr, eventStore: window.napp.eventStore })
    runtime.queue = createChatWorkers(3)
    runtime.counts = new Map()
    cleanup(() => {
      runtime.version++
      runtime.peersKey = null
      runtime.reads = null; runtime.counter = null; runtime.queue = null; runtime.counts = new Map()
      account.readAnchors$({}); account.unread$({})
      reads.close()
    })
  })
  useTask(({ track }) => {
    const [owner, contacts, summaries, conversations, recovery] = track(() => [
      account.pubkey$(), account.contacts$(), account.summaries$(), account.conversations$(), account.recovery$()
    ])
    if (!owner || !runtime.reads) return
    const peers = selectReadStatePeers({ owner, contacts, summaries, conversations, opened: queue?.opened })
    const key = `${recovery}|${[...peers].sort().join(',')}`
    if (runtime.peersKey === key) return
    runtime.peersKey = key
    const reads = runtime.reads
    account.deferHomeStartup('read-anchors', () => {
      if (runtime.reads === reads) return reads.setPeers(peers)
    })
  })
  useTask(({ track }) => {
    const [owner, ready, contacts, summaries, anchors, conversations] = track(() => [
      account.pubkey$(), account.ready$(), account.contacts$(), account.summaries$(), account.readAnchors$(), account.conversations$()
    ])
    if (!owner || !ready || demoEnabled || !runtime.counter || !runtime.queue) return
    const version = runtime.version
    const publish = () => {
      const next = {}
      for (const [peer, entry] of runtime.counts) if (entry.value > 0) next[peer] = entry.value
      account.unread$(next)
    }
    const peers = new Set(contacts.map(contact => contact.pubkey).filter(peer => peer !== owner))
    for (const peer of peers) {
      const summary = summaries[peer]?.event
      if (!summary || summaries[peer].verified === false) continue
      const local = conversations[peer]?.messages?.at(-1)
      const anchor = anchors[peer] ?? null
      const key = `${anchor ? `${anchor.id}:${anchor.created_at}` : ''}|${summary.id ?? ''}|${local?.id ?? ''}`
      if (runtime.counts.get(peer)?.key === key) continue
      // Keep the previous badge while the exact count is recomputed.
      runtime.counts.set(peer, { key, value: runtime.counts.get(peer)?.value ?? 0 })
      const counter = runtime.counter
      runtime.queue(() => counter.count(peer, anchor)).then(value => {
        if (runtime.version !== version) return
        const entry = runtime.counts.get(peer)
        if (entry?.key !== key) return
        runtime.counts.set(peer, { key, value })
        publish()
      }).catch(() => {})
    }
    let removed = false
    for (const peer of [...runtime.counts.keys()]) {
      if (peers.has(peer)) continue
      runtime.counts.delete(peer)
      removed = true
    }
    if (removed) publish()
  })
}

function useInitConversationPrefetch (account, queue, self) {
  const runtime = useMemo(() => ({ prefetch: null }))
  account.focusConversation = peer => { account.releaseHomeStartup(); queue.foreground = peer; queue.opened.add(peer); runtime.prefetch?.focus() }
  account.prefetchConversations = peers => {
    if (peers.length) queue.foreground = null
    runtime.prefetch?.setVisible(peers)
  }
  account.resetConversationPrefetch = () => {
    runtime.prefetch?.reset()
    if (!self.opened) self.chat?.pause(true)
    for (const peer of Object.keys(account.conversations$())) if (!queue.opened.has(peer)) account.chatFor(peer)?.pause(true)
  }
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner || demoEnabled) return
    const prefetch = createConversationPrefetch({
      isOpened: peer => queue.opened.has(peer), isPinned: peer => peer === owner,
      release: peer => account.releaseConversation(peer),
      prepare: (peer, signal) => (peer === owner ? self.chat : account.chatFor(peer))?.prefetchMedia(signal),
      async load (peer, signal) {
        if (signal.aborted) return false
        const chat = peer === owner ? self.chat : account.ensureConversation(peer)
        if (!chat) return false
        const stop = () => { if (!queue.opened.has(peer)) chat.pause() }
        signal.addEventListener('abort', stop, { once: true })
        try {
          let anchor = null
          if (peer !== owner) {
            await account.ensureReadAnchor?.(peer)
            if (signal.aborted) return false
            anchor = account.readAnchor?.(peer) ?? null
          }
          const loaded = await chat.ensureStarted(account.summaries$()[peer], { anchor })
          if (loaded && !signal.aborted) await chat.prefetchReferences(signal)
          return loaded
        } finally { signal.removeEventListener('abort', stop) }
      }
    })
    runtime.prefetch = prefetch
    cleanup(() => { prefetch.close(); runtime.prefetch = null; queue.opened.clear(); queue.foreground = null })
  })
}

function useInitAvatars (account) {
  const runtime = useMemo(() => ({ service: null }))
  account.avatarSnapshot = key => runtime.service?.snapshot(key) ?? null
  account.avatarDrawable = key => runtime.service?.drawable(key) ?? null
  account.confirmAvatar = (key, candidate, image) => runtime.service?.confirm(key, candidate, image)
  account.rejectAvatar = (key, candidate) => runtime.service?.reject(key, candidate)
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner && !demoEnabled) return
    const service = createAvatars({
      cache: avatarCache,
      onState: (key, state) => {
        if (runtime.service !== service) return
        account.avatarStates$(previous => {
          const next = { ...previous }
          if (state) next[key] = state
          else delete next[key]
          return next
        })
      }
    })
    runtime.service = service
    const detach = attachAvatars(service)
    cleanup(() => { detach(); service.close(); runtime.service = null; account.avatarStates$({}) })
  })
}

function useInitProfiles (account) {
  const retained = useMemo(() => new Map())
  const runtime = useMemo(() => ({ service: null, order: null, owner: null, orderCache: null, orderCacheTimer: null, pendingOrder: null }))
  const flushOrderCache = () => {
    clearTimeout(runtime.orderCacheTimer)
    runtime.orderCacheTimer = null
    const ids = runtime.pendingOrder
    runtime.pendingOrder = null
    if (!ids || !runtime.orderCache) return Promise.resolve()
    return runtime.orderCache.write(ids).catch(error => { if (runtime.owner) console.warn('Could not cache contact order', error) })
  }
  const scheduleOrderCache = ids => {
    if (!runtime.orderCache) return
    runtime.pendingOrder = [...ids]
    if (runtime.orderCacheTimer) return
    runtime.orderCacheTimer = setTimeout(() => { flushOrderCache() }, 250)
  }
  const visibleContactIds = (state = account.contactOrder$()) => orderHomeContacts(
    [...account.people$().filter(person => person.saved !== false), account.person$()],
    state
  ).map(person => person.id)
  // Establish contact-owned work before local-only avatars can finish a local miss.
  account.prepareContactProfiles = (owner, contacts, { start = false } = {}) => {
    if (runtime.owner !== owner) return
    const peers = new Set(contacts.map(contact => contact.pubkey))
    for (const pubkey of peers) if (!retained.has(pubkey)) retained.set(pubkey, observeProfile(pubkey))
    for (const [pubkey, interest] of retained) if (!peers.has(pubkey)) { interest.release(); retained.delete(pubkey) }
    // Gate the strip before publishing a newly loaded membership snapshot.
    if (start) runtime.order?.reconcile(contacts)
  }
  account.loadPerson = (pubkey, { signal } = {}) => {
    if (signal?.aborted) return Promise.resolve(null)
    const interest = observeProfile(pubkey)
    const release = () => { interest.release(); signal?.removeEventListener('abort', release) }
    signal?.addEventListener('abort', release, { once: true })
    if (signal?.aborted) release()
    return signal ? interest.ready : interest.ready.finally(release)
  }
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner) return
    account.contactOrder$({ ids: [], alphabetical: false })
    const service = createProfiles({
      owner, eventStore: window.napp.eventStore, remote: !demoEnabled,
      onProfile: (pubkey, profile) => {
        if (pubkey === owner) account.profile$(profile)
        else account.directory$(previous => ({ ...previous, [pubkey]: profile }))
      },
      onError: error => console.warn('Could not refresh profile', error)
    })
    runtime.service = service
    runtime.owner = owner
    const orderCache = globalThis.indexedDB ? createContactOrderCache({ owner, signer: window.nostr }) : null
    runtime.orderCache = orderCache
    const own = service.retain(owner, { remote: false })
    const order = createContactOrder({
      initialReady: pubkey => retained.get(pubkey)?.initialReady,
      localReady: pubkey => pubkey === owner ? own.localReady : retained.get(pubkey)?.localReady,
      nameFor: (pubkey, profile, contact) => pubkey === owner ? profileName(profile) : contactName(profile, contact?.petname, encodeNpub(pubkey)),
      self: { id: 'user', pubkey: owner },
      onChange: state => {
        if (runtime.order !== order) return
        account.contactOrder$(state)
        if (state.alphabetical && !demoEnabled) scheduleOrderCache(visibleContactIds(state))
      }
    })
    runtime.order = order
    orderCache?.read().then(ids => {
      if (runtime.order === order && ids.length) order.hydrate(ids)
    }).catch(error => { if (runtime.owner === owner) console.warn('Could not restore contact order', error) })
    const flush = () => { flushOrderCache() }
    window.addEventListener('pagehide', flush)
    const detach = attachProfiles(service)
    cleanup(() => {
      window.removeEventListener('pagehide', flush)
      const flushing = flushOrderCache()
      order.close(); runtime.order = null
      for (const interest of retained.values()) interest.release()
      retained.clear()
      own.release(); detach(); service.close(); runtime.service = null
      flushing.finally(() => orderCache?.close()).catch(() => {})
      runtime.orderCache = null
      runtime.owner = null
      account.directory$({}); account.contactOrder$({ ids: [], alphabetical: false })
    })
  })
  useTask(({ track }) => {
    const [owner, contactsOwner, contacts, state] = track(() => [account.pubkey$(), account.contactsOwner$(), account.contacts$(), account.contactsState$()])
    // Membership and owner are published separately. An intermediate empty
    // snapshot must not release interests or finish the startup cohort.
    if (!owner || contactsOwner !== owner || state !== 'loaded') return
    account.prepareContactProfiles(owner, contacts)
    runtime.order?.reconcile(contacts)
  })
  useTask(({ track }) => {
    const [owner, contactsOwner, state] = track(() => [
      account.pubkey$(), account.contactsOwner$(), account.contactOrder$(), account.contacts$(),
      account.directory$(), account.profile$(), account.selfPinned$()
    ])
    if (demoEnabled || !owner || contactsOwner !== owner || !state.alphabetical) return
    const ids = visibleContactIds(state)
    if (ids.length) scheduleOrderCache(ids)
  })
  useTask(({ track }) => { track(() => [account.recovery$(), account.retry$()]); runtime.service?.recoverLocal() })
  useTask(({ cleanup }) => cleanup(() => { for (const interest of retained.values()) interest.release(); retained.clear() }))
}

function useInitPrivateChats (account, queue) {
  const runtime = useMemo(() => ({ chats: new Map(), transport: null, contacts: null, outbox: [], decryptionPriority: null }))
  const patch = (peer, values) => account.conversations$(previous => ({ ...previous, [peer]: { ...previous[peer], ...values } }))
  account.delivery = () => { if (!runtime.transport) throw new Error('Account unavailable'); return runtime.transport }
  account.prioritizePendingDecryptions = peer => {
    const priority = { peer }
    runtime.decryptionPriority = priority
    runtime.transport?.setPendingDecryptionPriority(peer)
    return () => {
      if (runtime.decryptionPriority !== priority) return
      runtime.decryptionPriority = null
      runtime.transport?.setPendingDecryptionPriority(null)
    }
  }
  // Opening a chat warms the content-key lookup cache so the first send does
  // not pay the relay round trip. Best-effort: prefetchContentKeys never rejects.
  account.prefetchContentKeys = peer => {
    if (!/^[0-9a-f]{64}$/.test(peer || '')) return
    runtime.transport?.prefetchContentKeys?.([peer])?.catch(() => {})
  }
  account.ensureConversation = peer => {
    const owner = account.pubkey$()
    if (!owner || !/^[0-9a-f]{64}$/.test(peer || '') || peer === owner) return
    if (!runtime.chats.has(peer)) {
      const chat = createChat({
        pubkey: owner, peer, eventStore: window.napp.eventStore, signer: window.nostr, transport: runtime.transport,
        workers: work => queue.run(work, () => queue.foreground === peer ? 1 : 0),
        onMessages: messages => patch(peer, { messages }),
        onError: error => patch(peer, { error: error.message }),
        onSendError: account.reportSendError,
        onReference: (id, event) => patch(peer, { references: { ...account.conversations$()[peer]?.references, [id]: event } }),
        onHistoryState: historyState => patch(peer, { historyState }),
        onOlderState: older => patch(peer, { older }),
        onNewerState: newer => patch(peer, { newer }),
        onInitialLoad: () => patch(peer, { historyLoaded: true })
      })
      runtime.chats.set(peer, chat)
      chat.applyOutbox(runtime.outbox)
    }
    return runtime.chats.get(peer)
  }
  account.openConversation = peer => {
    account.releaseHomeStartup()
    account.prefetchContentKeys(peer)
    runtime.transport?.preparePeer(peer).catch(() => { console.warn(`Could not prepare peer ${peer} for private chat. Continuing...`) })
    const chat = account.ensureConversation(peer)
    if (!chat) return Promise.resolve(false)
    account.focusConversation(peer)
    patch(peer, { error: null })
    return Promise.resolve()
      .then(async () => {
        await account.ensureReadAnchor?.(peer)
        return chat.ensureStarted(account.summaries$()[peer], { anchor: account.readAnchor?.(peer) ?? null })
      })
      .catch(() => false)
  }
  account.releaseConversation = peer => {
    if (queue.opened.has(peer)) return
    runtime.chats.get(peer)?.close(); runtime.chats.delete(peer)
    account.conversations$(previous => { const next = { ...previous }; delete next[peer]; return next })
  }
  account.chatFor = peer => runtime.chats.get(peer)
  account.recoverContacts = () => runtime.contacts?.start() ?? Promise.resolve(false)
  // Priority recovery is best-effort: an older library or a channel that has
  // not been seen yet must never break navigation or sending.
  account.prioritizeRange = (peer, options) => {
    if (!/^[0-9a-f]{64}$/.test(peer || '')) return
    try { runtime.transport?.prioritizeRange?.(peer, options)?.catch(() => {}) } catch {}
  }
  account.setContact = async (peer, included) => {
    if (demoPeople.some(person => person.pubkey === peer)) return false
    if (!runtime.contacts) throw new Error('Account unavailable')
    return runtime.contacts.set(peer, included)
  }
  account.setPinned = async (peer, pinned) => {
    if (demoPeople.some(person => person.pubkey === peer)) return false
    if (!runtime.contacts) throw new Error('Account unavailable')
    return runtime.contacts.setPin(peer, pinned)
  }
  useTask(({ track, cleanup }) => {
    const owner = track(() => account.pubkey$())
    if (!owner || demoEnabled) return
    let closed = false
    let channelsKnown = false
    account.signerState$(null)
    account.contactsState$('loading')
    runtime.transport = createPrivateChats({
      owner, signer: dynamicContentKeySigner(window.nostr), eventStore: window.napp.eventStore, pendingDecryptionReady: false,
      onSendError: (error, attempt) => { if (!closed) account.reportSendError(error, attempt) },
      onOutbox: entries => {
        if (closed) return
        runtime.outbox = entries
        account.outbox$(entries)
        for (const chat of runtime.chats.values()) chat.applyOutbox(entries)
      },
      onError: error => { if (!closed) console.warn(`Private chat operation failed ${JSON.stringify(privateChatDiagnostic(error, owner))}`) }
    })
    runtime.transport.setPendingDecryptionPriority(runtime.decryptionPriority?.peer ?? null)
    runtime.contacts = createContacts({
      owner, signer: window.nostr, eventStore: window.napp.eventStore,
      canMigrate: () => isAccountAvailable(account.signerState$()),
      onChange: (contacts, { selfPinned }) => {
        if (closed) return
        account.prepareContactProfiles(owner, contacts, { start: true })
        account.selfPinned$(selfPinned)
        account.contactsOwner$(owner)
        account.contacts$(contacts)
        const reconcileChannels = () => {
          if (closed) return
          channelsKnown = true
          return runtime.transport.setPeers(contacts.map(contact => contact.pubkey)).then(() => retryPendingKeys())
        }
        // Once admitted, membership changes (especially removals) stay immediate.
        if (channelsKnown) reconcileChannels().catch(() => {})
        else account.deferHomeStartup('channels', reconcileChannels)
      },
      onState: state => { if (!closed) account.contactsState$(state) },
      onError: error => { if (!closed) console.warn('Could not load contacts', error) }
    })
    let availableApplied = false
    let wasAvailable = false
    let keysPending = true
    let forceKeysPending = false
    let keysRevision
    const retryPendingKeys = (force = false) => {
      if (force) forceKeysPending = true
      if (closed || !keysPending || !availableApplied || !channelsKnown) return
      const useForce = forceKeysPending
      keysPending = false
      forceKeysPending = false
      runtime.transport.retryPendingDecryptions(useForce ? { force: true } : undefined).catch(error => {
        if (closed) return
        keysPending = true
        forceKeysPending ||= useForce
        console.warn('Could not retry pending decryptions', error)
      })
    }
    const stateChanged = async (state, { resume = false } = {}) => {
      if (closed) return
      state = {
        ...state,
        supportsContentKeyMethods: state.access === 'allowed'
          ? state.supportsContentKeyMethods !== false && hasContentKeyMethods(window.nostr)
          : null
      }
      const available = isAccountAvailable(state)
      const changed = available !== availableApplied
      availableApplied = available
      // A new unlock must confirm membership again before publishing prepared
      // previews; signer notifications run reactive tasks synchronously.
      if (changed) runtime.transport.setPendingDecryptionReady(false)
      if (available && changed) {
        account.contactsState$('loading')
        const transport = runtime.transport
        account.deferHomeStartup('pending-decryption', () => {
          if (!closed && runtime.transport === transport && availableApplied) transport.setPendingDecryptionReady(true)
        })
      }
      if (available) account.prepareConversationSummaries()
      else account.suspendConversationSummaries()
      account.signerState$(state)
      if (!changed && !resume) return
      // Begin local transport readiness and cached contacts independently.
      // Individual channels and remote recovery continue in the background.
      const delivery = runtime.transport.setState(state).catch(error => { if (!closed) console.warn('Could not resume message delivery', error) })
      if (!available) { account.resetConversationPrefetch?.(); return delivery }
      if (!changed) return delivery
      account.resetConversationPrefetch?.()
      const reads = [runtime.contacts.start()]
      account.recovery$(value => value + 1)
      // Routes start history lazily. Recovery reopens only visited histories,
      // independently of the lightweight summaries maintained for the list.
      if (wasAvailable || account.historyState$() === 'unavailable') reads.push(account.recover?.())
      if (wasAvailable) for (const [peer, chat] of runtime.chats) if (queue.opened.has(peer)) reads.push(chat.start())
      wasAvailable = true
      await Promise.all([delivery, ...reads])
      retryPendingKeys()
    }
    const stopState = window.napp.onSignerStateChanged(stateChanged)
    stopState.ready?.catch(error => { if (!closed) console.warn('Signer state unavailable', error) })
    const stopKeys = window.napp.onContentKeysChanged?.(state => {
      if (closed || state.pubkey !== owner || state.revision === keysRevision) return
      keysRevision = state.revision
      keysPending = true
      retryPendingKeys(true)
    })
    stopKeys?.ready?.catch(error => { if (!closed) console.warn('Content key notifications unavailable', error) })
    const stopOnline = onOnline(async () => {
      if (!closed) await stateChanged(await window.napp.getSignerState(), { resume: true })
    })
    cleanup(() => {
      closed = true
      stopState(); stopOnline()
      stopKeys?.()
      account.signerState$(null)
      runtime.contacts?.close(); runtime.contacts = null
      runtime.transport?.close().catch(() => {}); runtime.transport = null
      for (const chat of runtime.chats.values()) chat.close()
      runtime.chats.clear(); runtime.outbox = []
      account.contacts$([]); account.contactsOwner$(null); account.selfPinned$(false); account.contactsState$('loading'); account.conversations$({})
    })
  })
}

export function useConversation (id$, { open = false, active$ = () => true } = {}) {
  const account = useAccount()
  const view = useStore(() => ({
    pubkey$: account.pubkey$,
    peer$ () { return id$() === 'user' ? account.pubkey$() : id$() },
    self$ () { return this.peer$() === account.pubkey$() },
    data$ () { return account.conversations$()[this.peer$()] || {} },
    messages$ () { return this.self$() ? account.messages$() : this.data$().messages || [] },
    references$ () { return this.self$() ? account.references$() : this.data$().references || {} },
    historyState$ () { return this.self$() ? account.historyState$() : this.data$().historyState || 'loading' },
    historyLoaded$ () { return this.self$() ? account.historyLoaded$() : !!this.data$().historyLoaded },
    error$ () { return this.self$() ? account.error$() : this.data$().error },
    ready$ () { return account.ready$() },
    older$ () { return this.self$() ? account.older$() : this.data$().older || { loading: false, hasOlder: false } },
    newer$ () { return this.self$() ? account.newer$() : this.data$().newer || { loading: false, error: null, hasNewer: false } },
    send (...args) {
      if (this.self$()) return account.send(...args)
      if (account.contactsState$() !== 'loaded' || !account.personFor(this.peer$())?.saved) throw new Error('CHAT_UNAVAILABLE')
      return account.chatFor(this.peer$()).send(...args)
    },
    localPersistenceFailures$ () { return localPersistenceFailures(account.outbox$(), account.pubkey$(), this.peer$()) },
    async retryLocalPersistence () {
      const owner = account.pubkey$(); const peer = this.peer$()
      const ids = this.localPersistenceFailures$().filter(entry => entry.localPersistence.retryable).map(entry => entry.id)
      for (const id of ids) {
        if (!active$() || owner !== account.pubkey$() || peer !== this.peer$() || !isAccountAvailable(account.signerState$())) return
        await account.delivery()?.retry(id)
      }
    },
    retryMessage (id) { return this.self$() ? account.retryMessage(id) : account.chatFor(this.peer$())?.retry(id) },
    deleteMessage (...args) { return this.self$() ? account.deleteMessage(...args) : account.chatFor(this.peer$())?.deleteMessage(...args) },
    resolveReference (reference) { return this.self$() ? account.resolveReference(reference) : account.chatFor(this.peer$())?.resolveReference(reference) },
    createMediaReader (options) { return this.self$() ? account.createMediaReader(options) : account.chatFor(this.peer$()).createMediaReader(options) },
    readFiles (options) { return account.readFiles(options) },
    loadOlder () { return this.self$() ? account.loadOlder() : account.chatFor(this.peer$())?.loadOlder() },
    loadNewer () { return this.self$() ? account.loadNewer() : account.chatFor(this.peer$())?.loadNewer() ?? Promise.resolve(false) },
    recover () { return this.self$() ? account.recover() : account.openConversation(this.peer$()) },
    retry$ () { this.recover() }
  }))
  useTask(({ track, cleanup }) => {
    const [peer, owner, active] = track(() => [view.peer$(), account.pubkey$(), active$()])
    if (open && active && owner && /^[0-9a-f]{64}$/.test(peer || '') && !demoEnabled) cleanup(account.prioritizePendingDecryptions(peer))
  })
  useTask(({ track, cleanup }) => {
    const peer = track(() => active$() && view.peer$())
    if (!peer || peer === account.pubkey$()) return
    const interest = observeProfile(peer)
    cleanup(interest.release)
  })
  useTask(({ track }) => {
    const [peer, owner, ready, initialized, active] = track(() => [view.peer$(), account.pubkey$(), account.signerState$(), account.ready$(), active$()])
    if (open && active && peer && owner && initialized && (isAccountAvailable(ready) || demoEnabled) && !demoPeople.some(person => person.id === peer)) {
      const work = peer === owner ? account.openSelfConversation() : account.openConversation(peer)
      work?.catch(() => {})
    }
  })
  return view
}
