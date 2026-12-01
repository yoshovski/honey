import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

test('signed catalog sessions receive only authorized metadata, images and sharing controls', async t => {
  const tmp = await realpath(await mkdtemp(join(tmpdir(), 'honey-private-')))
  t.after(() => rm(tmp, {recursive:true,force:true}))
  const app = join(tmp, 'app'), data = join(tmp, 'data')
  await Promise.all(['dist/config','dist/type','lib'].map(dir => mkdir(join(app,dir),{recursive:true})))
  await Promise.all(['assets/marks','assets/covers'].map(dir => mkdir(join(data,dir),{recursive:true})))
  await cp(new URL('../server.mjs',import.meta.url),join(app,'server.mjs'))
  await cp(new URL('../lib/',import.meta.url),join(app,'lib'),{recursive:true})
  const site = {ui:{name:'Example site',icon:'/config/brand.png'},privateField:'Never sent to browsers'}
  const shared = {id:'one',group:'Calendar',name:'Calendar',roles:['admin','member'],kind:'App',href:'https://example.test/one',
    mark:'/marks/calendar.png', projects:['Launch'], projectInfo:{Launch:['folder','Launch', 'blue', 'Private',0],Internal:['folder','Hidden']}}
  const restricted = {id:'two',group:'Private',name:'Console',roles:['admin'],kind:'Console',mark:'/marks/private.png',href:'https://example.test/two',projects:['Internal']}
  const catalog = {services:[shared,restricted],gear:[],home:[],portal:{
    audiences:[{role:'member',label:'Members'},{role:'reviewer',label:'Reviewers'}],pinProfiles:{member:'staff'},
    workspaces:[{name:'Launch',sourceName:'Launch',cover:'/covers/launch.jpg'}, {name:'Internal',sourceName:'Internal',cover:'/covers/internal.jpg'}],
  }}
  await Promise.all([
    writeFile(join(data,'catalog.json'), JSON.stringify(catalog)),
    writeFile(join(app,'dist/config/config.json'), JSON.stringify(site)),
    writeFile(join(app,'dist/config/backup.json'), '{}'),
    writeFile(join(app,'dist/config/brand.png'), 'site image'),
    writeFile(join(app,'dist/type/instrument-sans.woff2'), 'font'),
    ...['marks/calendar.png','marks/private.png','covers/launch.jpg','covers/internal.jpg'].map(p => writeFile(join(data,'assets',p),'image')),
  ])
  const keys = generateKeyPairSync('rsa',{modulusLength:2048})
  const jwk = { ...keys.publicKey.export({format:'jwk'}), kid:'test' }
  const idp = createServer((req,res) => {
    res.setHeader('content-type','application/json')
    res.end(JSON.stringify(req.url === '/jwks' ? {keys:[jwk]} : {jwks_uri:issuer+'/jwks'}))
  })
  const issuer = await listen(idp)
  t.after(() => new Promise(resolve => idp.close(resolve)))
  const reservation = createServer()
  const origin = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  const child = spawn(process.execPath,[join(app,'server.mjs')], {env:{
    NODE_ENV:'production', PORT:new URL(origin).port, HONEY_BIND:'127.0.0.1', PUBLIC_URL:origin,
    OIDC_ISSUER:issuer, OIDC_CLIENT_ID:'test-client', HONEY_LIBRARY_FILE:join(data,'catalog.json'),
  },stdio:['ignore','pipe','pipe']})
  const exit = once(child,'exit')
  let errors = ''
  child.stderr.on('data', chunk => { errors += chunk })
  t.after(async () => {child.kill(); await exit})
  await Promise.race([once(child.stdout,'data'),exit.then(() => {throw Error('Server did not start: '+errors)})])
  function token(role) {
    const encode = v => Buffer.from(JSON.stringify(v)).toString('base64url')
    const content = encode({alg:'RS256',kid:'test'})+'.'+encode({aud:'test-client',iss:issuer,sub:'user-'+role,exp:Math.floor(Date.now()/1000)+120,
      'urn:zitadel:iam:org:project:roles':{[role]:{}}})
    return content+'.'+sign('sha256',Buffer.from(content),keys.privateKey).toString('base64url')
  }
  const auth = {admin:token('admin'),member:token('member'),reviewer:token('reviewer')}
  const request = (path, role, body) => fetch(origin+path,{
    method:body?'POST':'GET',headers:{
      ...(role && {authorization:'Bearer '+auth[role]}), ...(body && {origin,'content-type':'application/json'}),
    },...(body && {body:JSON.stringify(body)}),
  })
  const config = async role => {
    const res = await request('/config/config.it.json',role)
    assert.equal(res.status,200)
    return res.json()
  }
  assert.equal((await request('/config/config.json')).status,401)
  assert.equal((await request('/marks/calendar.png')).status,401)
  const member = await config('member')
  assert.equal(member.ui.name,'Example site')
  assert.equal(member.library.portal.enabled,true)
  assert.equal(member.library.pinProfile,'staff')
  assert.equal(member.privateField,undefined)
  assert.equal(member.library.audiences,undefined)
  assert.equal(member.library.review,undefined)
  assert.deepEqual(member.services.map(row=>row.id),['one'])
  assert.equal(member.services[0].projectInfo.Launch[3],'')
  assert.equal(member.services[0].projectInfo.Internal,undefined)
  assert.deepEqual(member.library.portal.workspaces.map(w=>w.name),['Launch'])
  for (const p of ['/marks/calendar.png','/covers/launch.jpg','/config/brand.png']) {
    const image = await request(p,'member')
    assert.equal(image.status,200,p)
    assert.match(image.headers.get('cache-control'), /private/)
  }
  assert.equal((await request('/type/instrument-sans.woff2')).status,200)
  for (const p of ['/config/backup.json','/marks/private.png','/covers/internal.jpg','/assets/catalog.json','/review/open','/compare/'])
    assert.equal((await request(p,'member')).status,404,p)
  assert.equal((await request('/covers/internal.jpg','admin')).status,200)
  const admin = await config('admin')
  assert.deepEqual(admin.library.audiences,catalog.portal.audiences)
  const grant = {action:'visibility',id:'two',revision:0,audiences:['unknown'],people:[]}
  assert.equal((await request('/api/library/destination','admin',grant)).status,400)
  assert.equal((await request('/api/library/destination','member',grant)).status,403)
  assert.equal((await request('/api/library/destination','admin',{...grant,audiences:['reviewer']})).status,200)
  const reviewer = await config('reviewer')
  assert.deepEqual(reviewer.services.map(row=>row.id),['two'])
  assert.deepEqual(reviewer.library.personalPins,['Private'])
  assert.equal((await request('/marks/private.png','reviewer')).status,200)
})
