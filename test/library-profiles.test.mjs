import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { libraryConfig } from '../server.mjs'

const catalog = {
  services: [
    { id: 'photos', group: 'Photos', name: 'Open Photos', kind: 'App', cat: 'Home & family', roles: ['admin','editor','team'], href: 'https://photos.example', pinOrder: {admin:2, team:1} },
    { id: 'source', group: 'Photos', name: 'Source repository', kind: 'Repository', roles: ['admin'], href: 'https://example.test/photos' },
    { id: 'api', group: 'LiteLLM', name: 'API', kind: 'API', env: 'Lab', node: 'lab', roles: ['admin'], href: 'https://llm.example', pinOrder: {admin:1} },
    { id: 'stack', group: 'Infrastructure only', name: 'Inventory', kind: 'Inventory', node: 'lab', members: ['service'], roles: ['admin'] },
  ],
  gear: [{name:'lab',rows:[{name:'service',stack:'example'}]}],
  home: ['Photos'],
}

async function start(t, catalogFile, role) {
  const reservation = createServer().listen(0, '127.0.0.1')
  await once(reservation, 'listening')
  const port = reservation.address().port
  await new Promise(resolve => reservation.close(resolve))
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { NODE_ENV:'test', PORT: String(port), HONEY_BIND:'127.0.0.1', HONEY_LIBRARY_FILE:catalogFile,
      HONEY_DEV_USER: role ? role + ' <' + role + '@honey.invalid>|' + role : '' },
    stdio:['ignore','pipe','pipe'],
  })
  const finished = once(child, 'exit')
  const close = async () => { if (child.exitCode === null && !child.killed) child.kill(); await finished }
  t.after(close)
  await Promise.race([once(child.stdout,'data'), finished.then(() => { throw Error('Honey failed to start') })])
  const base = 'http://127.0.0.1:' + port
  return {
    close,
    get: path => fetch(base + '/api/library/' + path),
    post: (path, body, origin = base) => fetch(base + '/api/library/' + path, {
      method:'POST', headers:{ 'Content-Type':'application/json', Origin:origin }, body:JSON.stringify(body),
    }),
  }
}

test('group edits keep identity stable, and independent identities own their persisted pin sets', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'honey-library-'))
  const file = join(folder, 'catalog.json')
  try {
    await writeFile(file, JSON.stringify(catalog), {mode:0o600})
    const [admin, editor, team, signedOut] = await Promise.all(['admin','editor','team',''].map(role => start(t, file, role)))
    assert.equal((await signedOut.get('pins')).status, 403)
    assert.equal((await editor.get('group?group=LiteLLM')).status, 404)
    assert.equal((await editor.post('pins',{group:'LiteLLM',pinned:true})).status, 404)
    assert.equal((await editor.post('pins',{group:'Photos',pinned:true},'https://invalid.example')).status, 403)
    const update = {group:'Photos',displayName:'Team albums',category:'Productivity & knowledge',revision:0}
    assert.equal((await team.post('group',update)).status,403)
    const edited = await admin.post('group',update)
    assert.equal(edited.status,200)
    assert.equal((await edited.json()).revision,1)
    assert.equal((await admin.post('group',{...update,displayName:'Older name'})).status,409)
    assert.equal((await admin.post('group',{...update,revision:1,category:'Imaginary'})).status,400)
    assert.equal((await admin.post('group',{...update,group:'Infrastructure only',displayName:'Container service'})).status,200)
    const after = JSON.parse(await readFile(file, 'utf8'))
    assert.deepEqual(after.services, catalog.services)
    assert.deepEqual(after.gear, catalog.gear)
    assert.deepEqual(after.home, catalog.home)
    assert.equal((await (await team.get('group?group=Photos')).json()).displayName,'Team albums')
    const cfg = libraryConfig({}, after, {email:'team@honey.invalid',roles:['team']})
    assert.deepEqual(Object.keys(cfg.library.groupMetadata), ['Photos'])
    assert.deepEqual(cfg.services.map(row => row.id), ['photos'])
    assert.deepEqual(cfg.services[0].pinOrder,{team:1})

    const adminBefore = await (await admin.get('pins')).json()
    assert.deepEqual(adminBefore.groups,['LiteLLM','Photos'])
    assert.deepEqual((await (await editor.get('pins')).json()).groups,['Photos'])
    const updates = await Promise.all([
      editor.post('pins',{group:'Photos',pinned:false,user:'team'}),
      team.post('pins',{group:'Photos',pinned:false}),
      admin.post('pins',{group:'Infrastructure only',pinned:true}),
      admin.post('group',{...update,revision:1,displayName:'Our albums'}),
    ])
    assert.deepEqual(updates.map(response => response.status), [200,200,200,200])
    const teamAfter = await (await team.get('pins')).json()
    assert.deepEqual(teamAfter.groups,[])
    assert.deepEqual((await (await editor.get('pins')).json()).groups,[])
    const adminAfter = await (await admin.get('pins')).json()
    assert.deepEqual(adminAfter.groups,['LiteLLM','Photos','Infrastructure only'])
    assert.equal((await admin.post('pins',{groups:[],revision:adminBefore.revision})).status,409)
    const repinned = await (await editor.post('pins',{group:'Photos',pinned:true})).json()
    assert.deepEqual(repinned.groups,['Photos'])
    assert.deepEqual(await (await editor.post('pins',{group:'Photos',pinned:true})).json(),repinned)
    assert.deepEqual(await (await team.get('pins')).json(),teamAfter)
    assert.equal((await admin.post('pins',{groups:['Photos','LiteLLM'],revision:adminAfter.revision})).status,200)
    await team.close()
    const reopened = await start(t, file, 'team')
    assert.deepEqual(await (await reopened.get('pins')).json(),teamAfter)
    const privateFiles = (await readdir(folder)).filter(name => name.includes('.pins-'))
    assert.equal(privateFiles.length,3)
    for (const name of privateFiles) {
      assert.match(name,/^catalog\.json\.pins-[0-9a-f]{64}\.json$/)
      assert.equal((await stat(join(folder,name))).mode & 0o777,0o600)
    }
    const updated = JSON.parse(await readFile(file,'utf8'))
    assert.equal(updated.groupMetadata.Photos.displayName,'Our albums')
    assert.deepEqual(updated.services,catalog.services)
  } finally { await rm(folder,{recursive:true,force:true}) }
})

test('sharing updates customized shelves once per grant and survives a restart', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'honey-share-pins-'))
  const file = join(folder, 'catalog.json')
  const rows = [
    { id:'notes', group:'Notes', name:'Notes', roles:['admin','editor'], pinOrder:{editor:1} },
    { id:'drive', group:'Drive', name:'Drive', roles:['admin','editor'], pinOrder:{editor:2} },
    { id:'prod', group:'Model gateway', name:'API endpoint', env:'Production', roles:['admin'] },
    { id:'lab', group:'Model gateway', name:'API endpoint', env:'Lab', roles:['admin'] },
  ].map(row => ({ ...row, href:'https://example.test/' + row.id, kind:'API' }))
  await writeFile(file, JSON.stringify({ services:rows, gear:[], home:[], portal:{audiences:[{role:'team',label:'Team'}]} }))
  t.after(() => rm(folder, {recursive:true, force:true}))

  const [admin, editor, team] = await Promise.all(['admin','editor','team'].map(role => start(t, file, role)))
  const readCatalog = async () => JSON.parse(await readFile(file,'utf8'))
  const pins = async account => (await (await account.get('pins')).json()).groups
  const post = async (account, path, body) => {
    const response = await account.post(path, body)
    assert.equal(response.status, 200)
    return response.json()
  }
  async function edit(id, action, changes = {}) {
    const row = (await readCatalog()).services.find(item => item.id === id)
    return post(admin, 'destination', { id, revision:row.revision || 0, action, ...changes })
  }
  const grant = (id, audiences) => edit(id, 'visibility', { audiences })
  const sharedRows = async role => libraryConfig({}, await readCatalog(), {roles:[role]}).services.map(row => row.id)

  // Change the original order before the share, so a reset to defaults fails.
  const before = await (await editor.get('pins')).json()
  await post(editor, 'pins', {groups:['Drive','Notes'],revision:before.revision})
  await grant('prod',['editor'])
  const afterShare = await pins(editor)
  assert.deepEqual(afterShare.filter(group => group !== 'Model gateway'), ['Drive','Notes'])
  assert.equal(afterShare.filter(group => group === 'Model gateway').length,1)
  assert.deepEqual(await sharedRows('editor'), ['notes','drive','prod'])
  assert.deepEqual(await sharedRows('team'), [])
  assert.deepEqual(await pins(team), [])

  // Both endpoints are now shared, but there is only one entry for the app.
  await grant('lab',['editor'])
  assert.deepEqual(await pins(editor), afterShare)
  await post(editor, 'pins', {group:'Model gateway',pinned:false})
  await editor.close()
  const reopened = await start(t, file, 'editor')
  assert.deepEqual(await pins(reopened), ['Drive','Notes'])
  await edit('prod','edit-fields',{changedFields:['name'],group:'Model gateway',href:rows[2].href,name:'Production API'})
  await grant('prod',['editor','team'])
  assert.deepEqual(await pins(reopened), ['Drive','Notes'])
  assert.deepEqual(await pins(team), ['Model gateway'])
  assert.deepEqual(await sharedRows('team'), ['prod'])
  const imported = await post(team, 'pins', {groups:[],migrateLegacy:true})
  assert.deepEqual(imported.groups,['Model gateway'])

  await grant('lab',[])
  await edit('prod','archive')
  // The earlier unpin still applies if the account reorganizes other apps while the grant is hidden.
  await post(reopened, 'pins', {group:'Notes',pinned:false})
  await edit('prod','restore')
  assert.deepEqual(await pins(reopened), ['Drive'])
  await post(reopened, 'pins', {group:'Notes',pinned:true})
  await edit('lab','edit-fields',{changedFields:['audiences'],audiences:['editor'],group:'Model gateway',href:rows[3].href})
  assert.deepEqual(await pins(reopened), afterShare)
  await post(reopened,'pins',{group:'Model gateway',pinned:false})
  await grant('lab',[])
  await grant('prod',['team'])
  assert.deepEqual(await sharedRows('editor'), ['notes','drive'])
  await grant('prod',['editor','team'])
  assert.deepEqual(await pins(reopened), afterShare)

  // Creating a destination with grants already selected must run the same logic.
  const captured = await post(admin, 'destination', {name:'Team guide',href:'https://example.test/guide',audiences:['team']})
  assert.deepEqual((await pins(team)).sort(), ['Model gateway','Team guide'])
  assert.ok(!(await sharedRows('editor')).includes(captured.id))
  await edit('prod','archive')
  assert.deepEqual(await pins(team), ['Team guide'])
  assert.deepEqual(await pins(reopened), ['Drive','Notes'])
  assert.deepEqual(await sharedRows('team'), [captured.id])
  await edit('prod','restore')
  assert.deepEqual((await pins(team)).sort(), ['Model gateway','Team guide'])
})
