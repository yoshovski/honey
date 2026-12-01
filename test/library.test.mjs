import test from 'node:test'
import assert from 'node:assert/strict'
import { libraryConfig } from '../server.mjs'
import { editDestination } from '../lib/catalog.mjs'
import { changePersonalPins } from '../lib/library-profiles.mjs'

const makeCatalog = () => ({
  portal: {audiences:[{role:'editor',label:'Editors'}]},
  services: [
    {
      id: 'a',
      name: 'Production',
      group: 'Example',
      roles: ['admin'],
      people: ['acct-editor'],
      href: 'https://example.org',
      desc: 'Read project messages.',
    },
    {
      id: 'b',
      name: 'Guide',
      group: 'Example',
      roles: ['admin'],
      href: 'https://example.org/guide',
      desc: 'Read project messages.',
    },
    { id: 'c', name: 'Archived', group: 'Retired', roles: ['team'], archived: true },
  ],
  gear: [{ name: 'lab', rows: [] }],
  home: ['Example', 'Retired'],
})
test('server scopes groups, individual grants, archived links and operator inventory', () => {
  const catalog = makeCatalog()
  const config = (user) => libraryConfig({ ui: {} }, catalog, user)
  const guest = config({ name: 'Editor', sub: 'acct-editor', roles: [] })
  assert.deepEqual(
    guest.services.map((r) => r.id),
    ['a'],
  )
  for (const field of ['roles', 'people', 'audiences']) assert.ok(!(field in guest.services[0]))
  assert.deepEqual(guest.gear, [])
  assert.deepEqual(guest.library.archived, [])
  assert.deepEqual(guest.library.home, ['Example'])
  assert.equal(config({ name: 'Team', roles: ['team'] }).services.length, 0)
  assert.equal(config(false).services.length, 0)
  const admin = config({ name: 'Owner', roles: ['admin'] })
  assert.equal(admin.services.length, 2)
  assert.equal(admin.library.archived[0].id, 'c')
  assert.deepEqual(admin.services[0].people, ['acct-editor'])
})
test('imported individual grants and signed-in defaults retain their distinct audiences', () => {
  const catalog = makeCatalog()
  catalog.services = [
    { id: 'personal', group: 'Personal', people: ['account-one'] },
    { id: 'second', group: 'Another', roles: [], people: ['account-one'] },
    { id: 'everyone', group: 'Shared' },
  ]
  const rowsFor = sub => libraryConfig({}, catalog, { sub, roles: [] }).services.map(row => row.id)
  assert.deepEqual(rowsFor('account-one'), ['personal', 'second', 'everyone'])
  assert.deepEqual(rowsFor('account-two'), ['everyone'])
})
test('importer metadata stays with its owner when a destination is shared', () => {
  const catalog = makeCatalog()
  catalog.services[0].operatorMetadata = 'importer bookkeeping'
  catalog.groupMetadata = { Example: { displayName: 'Calendar', category: 'Unsorted', revision: 1, importerNote: 'source record' } }
  const guest = libraryConfig({}, catalog, { sub: 'acct-editor', roles: [] })
  assert.equal(guest.services[0].operatorMetadata, undefined)
  assert.deepEqual(guest.library.groupMetadata.Example, { displayName: 'Calendar', category: 'Unsorted', revision: 1 })
  assert.equal(catalog.groupMetadata.Example.importerNote, 'source record')
})
test('editing the shared description invalidates stale sibling edits and keeps link grants separate', () => {
  const catalog = makeCatalog()
  const body = {
    id: 'a',
    revision: 0,
    group: 'Example',
    name: 'Production',
    description: 'Reply to customer messages.',
    href: 'https://example.org',
    kind: 'App',
    actionMode: 'open',
    cat: 'Projects & business',
    network: 'Internet',
    login: 'App login',
    people: ['acct-editor'],
  }
  editDestination(catalog, body)
  assert.equal(catalog.services[1].desc, body.description)
  assert.throws(
    () => editDestination(catalog, { ...body, id: 'b' }),
    (e) => e.status === 409,
  )
  assert.deepEqual(catalog.services[1].people, undefined)
  assert.deepEqual(catalog.services[0].people, ['acct-editor'])
  editDestination(catalog, { id: 'a', revision: 1, action: 'archive' })
  editDestination(catalog, { id: 'a', revision: 2, action: 'restore' })
  assert.equal(catalog.services[0].archived, false)
})
test('sharing one destination preserves its content and sibling audiences, and rejects a stale edit', () => {
  const catalog = makeCatalog()
  const sibling = structuredClone(catalog.services[1])
  const { href, desc } = catalog.services[0]
  const request = { action: 'visibility', id: 'a', revision: 0, audiences: ['editor'], people: ['acct-2'] }
  editDestination(catalog, request)
  const updated = catalog.services[0]
  assert.equal(updated.href, href)
  assert.equal(updated.desc, desc)
  assert.deepEqual(updated.roles, ['admin', 'editor'])
  assert.deepEqual(updated.people, ['acct-2'])
  assert.deepEqual(catalog.services[1], sibling)
  assert.throws(
    () => editDestination(catalog, request),
    (error) => error.status === 409,
  )
})

test('URL alone creates an admin-only unfiled link that can be named and categorized later', () => {
  const catalog = makeCatalog()
  const id = editDestination(catalog, { href: 'docs.example.org/guide' })
  const row = catalog.services.find((row) => row.id === id)
  assert.equal(row.href, 'https://docs.example.org/guide')
  assert.equal(row.group, 'docs.example.org')
  assert.equal(row.cat, 'Unsorted')
  assert.deepEqual(row.roles, ['admin'])
  assert.deepEqual(row.projects, [])
  assert.equal(row.desc, '')
  editDestination(catalog, { ...row, group: '', name: 'Guide', cat: 'Infrastructure', revision: 1 })
  assert.equal(row.group, 'Guide')
  assert.equal(row.id, id)
  assert.equal(row.cat, 'Infrastructure')
})
test('a standalone link shares an app group only when the admin chooses the app', () => {
  const catalog = makeCatalog()
  const editId = (body) => editDestination(catalog, body)
  const first = editId({ href: 'https://example.org/a', name: 'Example' })
  const second = editId({ href: 'https://example.org/b', name: 'Example' })
  assert.deepEqual(
    catalog.services.filter((r) => [first, second].includes(r.id)).map((r) => r.group),
    ['Example (2)', 'Example (3)'],
  )
  editId({ href: 'https://example.org/c', group: 'Example' })
  assert.equal(catalog.services.at(-1).group, 'Example')
  for (const href of [
    'javascript:alert(1)',
    'file:///tmp/x',
    'https://user:password@example.org',
    'bad url',
  ]) {
    assert.throws(() => editId({ href }))
  }
})

test('editing a link label preserves its imported metadata, resource grants, app identity and siblings', () => {
  const catalog = makeCatalog()
  const original = Object.assign(catalog.services[0], {
    primary: true, pinOrder:{admin:2}, customFlag:'imported',
    env:'Production', cat:'Infrastructure', kind:'API', node:'lab',
    alias:'original alias', mark:'/marks/litellm.png', projects:[], roles:['admin','team'],
  })
  const before = structuredClone(original)
  const sibling = structuredClone(catalog.services[1])
  editDestination(catalog, {
    action:'edit-fields', changedFields:['name'], id:'a', revision:0, group:'Example',
    name:'New API label', href:before.href, kind:'API', env:'Production', node:'lab',
    network:'Unspecified', login:'Unspecified', actionMode:'copy', projects:[],
  })
  const {revision, editedAt, ...saved} = original
  assert.deepEqual(saved,{...before,name:'New API label'})
  assert.equal(revision,1)
  assert.ok(editedAt)
  assert.deepEqual(catalog.services[1],sibling)
})

test('existing and newly granted links pin only for their exact subjects or explicit recipient roles', () => {
  const catalog = makeCatalog()
  const user = (sub, roles = []) => ({name:'Shared name',email:'shared@example.test',sub,roles})
  const config = (identity, savedPins) => libraryConfig({},catalog,identity,savedPins)
  const editor = user('acct-editor')
  const nearMatch = user('acct-editor-2')
  const roleMatch = user('unrelated-id',['editor'])

  // Imported catalog rows predate the new sharing behavior and have no pin order.
  assert.deepEqual(config(editor).library.personalPins,['Example'])
  assert.deepEqual(config(nearMatch).library.personalPins,[])
  assert.deepEqual(config(roleMatch).library.personalPins,[])
  assert.deepEqual(config(user('admin-id',['admin'])).library.personalPins,[])
  assert.deepEqual(config(false).library.personalPins,[])
  // This is the complete persisted pin document produced before automatic sharing pins.
  const previouslyCustomized = {groups:[],revision:3}
  assert.deepEqual(config(editor,previouslyCustomized).library.personalPins,[])

  editDestination(catalog, {
    action:'visibility', id:'b', revision:0, audiences:['editor'], people:['acct-editor','second-named-recipient'],
  })
  const both = config(editor)
  assert.deepEqual(both.services.map(row => row.id),['a','b'])
  assert.deepEqual(both.library.personalPins,['Example'])
  assert.deepEqual(config(editor,previouslyCustomized).library.personalPins,['Example'])
  const roleOnly = config(roleMatch)
  assert.deepEqual(roleOnly.services.map(row => row.id),['b'])
  assert.deepEqual(roleOnly.library.personalPins,['Example'])
  assert.deepEqual(config(nearMatch).services,[])
  assert.deepEqual(config(nearMatch).library.personalPins,[])
  assert.deepEqual(config(user('other',['team'])).library.personalPins,[])
  assert.deepEqual(config(user('second-named-recipient')).library.personalPins,['Example'])
  assert.ok(!JSON.stringify(roleOnly).includes('second-named-recipient'))
  assert.ok(!JSON.stringify(roleOnly).includes('acct-editor'))
  for (const row of both.services) {
    for (const field of ['roles','people','audiences']) assert.ok(!(field in row))
  }
  assert.deepEqual(both.gear,[])
  assert.deepEqual(both.library.archived,[])
  catalog.services.push({id:'public',group:'Public status',name:'Status',href:'https://example.test/status',roles:[]})
  assert.deepEqual(config(nearMatch).services.map(row => row.id),['public'])
  assert.deepEqual(config(nearMatch).library.personalPins,[])
})

test('editing one preference while another grant is archived preserves new and previously selected pins', () => {
  const user = {sub:'acct-editor',roles:['editor']}
  const catalog = {
    services:[
      {id:'notes',group:'Notes',roles:['admin','editor']},
      {id:'first',group:'First workflow',roles:['admin']},
      {id:'later',group:'Later workflow',roles:['admin']},
    ].map(row => ({...row,name:row.group,kind:'App',href:'https://example.test/' + row.id})),
    gear:[], home:[],
  }
  let saved = null
  const config = () => libraryConfig({},catalog,user,saved)
  const pins = () => config().library.personalPins
  function select(group, pinned) {
    const visibleIds = new Set(config().services.map(row => row.id))
    const visibleRows = catalog.services.filter(row => visibleIds.has(row.id))
    saved = changePersonalPins(visibleRows, user, saved, {group,pinned})
  }
  function edit(id, action, changes = {}) {
    const row = catalog.services.find(item => item.id === id)
    editDestination(catalog,{id,action,revision:row.revision || 0,...changes})
  }
  select('Notes',false)
  edit('first','visibility',{audiences:['editor']})
  edit('first','archive')
  edit('later','visibility',{audiences:['editor']})
  assert.deepEqual(pins(),['Later workflow'])

  // This account has only seen the later share. Its next edit must leave the earlier invitation intact.
  select('Notes',true)
  edit('first','restore')
  assert.deepEqual(pins().sort(),['First workflow','Later workflow','Notes'])

  select('First workflow',false)
  select('First workflow',true)
  edit('first','archive')
  select('Notes',false)
  assert.deepEqual(pins(),['Later workflow'])
  edit('first','restore')
  assert.deepEqual(pins().sort(),['First workflow','Later workflow'])
})
