import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server,'listening')
  return 'http://127.0.0.1:' + server.address().port
}

test('widget POSTs require the dashboard origin and GETs retain their signed-in behavior', async t => {
  const app = await realpath(await mkdtemp(join(tmpdir(),'honey-widget-')))
  t.after(() => rm(app,{recursive:true,force:true}))
  await cp(new URL('../server.mjs',import.meta.url),join(app,'server.mjs'))
  await cp(new URL('../lib/',import.meta.url),join(app,'lib'),{recursive:true})
  await mkdir(join(app,'dist','config'),{recursive:true})
  await writeFile(join(app,'dist/config/config.json'), JSON.stringify({jarvis:{roles:['member']}}))
  await writeFile(join(app,'dist/index.html'), '<!doctype html><title>Honey</title>')

  const calls = []
  const widget = createServer(async (req,res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    calls.push({path:req.url, method:req.method, user:req.headers['x-jarvis-user'], body})
    res.setHeader('content-type','application/json')
    res.end('{"ok":true}')
  })
  const backend = await listen(widget)
  t.after(() => { widget.close(); widget.closeAllConnections() })
  const reservation = createServer()
  const local = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  const canonical = 'https://portal.example.test'
  const child = spawn(process.execPath,[join(app,'server.mjs')],{env:{
    NODE_ENV:'test', HONEY_BIND:'127.0.0.1', PORT:new URL(local).port, PUBLIC_URL:canonical,
    HONEY_DEV_USER:'Member <member@example.test>|member', JARVIS_API_URL:backend, JARVIS_API_TOKEN:'test-widget',
  },stdio:['ignore','pipe','pipe']})
  const exit = once(child,'exit')
  t.after(async () => {child.kill(); await exit})
  await Promise.race([once(child.stdout,'data'),exit.then(() => {throw Error('Local Honey server did not start')})])
  const shell = await fetch(local)
  assert.equal(shell.status,200)
  assert.equal(shell.headers.get('x-frame-options'),'DENY')
  assert.match(shell.headers.get('content-security-policy'),/frame-ancestors 'none'/)

  const post = headers => fetch(local + '/jarvis-api/ask',{method:'POST',headers,body:'test question'})
  assert.equal((await post({})).status,403)
  assert.equal((await post({origin:'https://another.example.test'})).status,403)
  assert.deepEqual(calls,[])
  assert.deepEqual(await (await post({origin:canonical})).json(),{ok:true})
  assert.deepEqual(await (await fetch(local + '/jarvis-api/me')).json(),{ok:true})
  assert.deepEqual(calls,[
    {path:'/widget/ask',method:'POST',user:'member@example.test',body:'test question'},
    {path:'/widget/me',method:'GET',user:'member@example.test',body:''},
  ])
})
