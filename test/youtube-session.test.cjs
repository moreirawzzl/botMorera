const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { inspectSession, prepareSession, isLoginRefusal } = require('../hiyuki/arquivos/js/youtube-session')
const row = (name, exp=0, domain='.youtube.com') => [domain,'TRUE','/','TRUE',exp,name,'dummy-not-real'].join('\t')
function fixture(t, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'youtube-session-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const file=path.join(dir,'source.txt')
  if(content!==undefined)fs.writeFileSync(file,content)
  return {dir,file}
}
const header='# Netscape HTTP Cookie File\n'
test('missing file and invalid header are distinguished', t=>{
  const {file}=fixture(t)
  assert.equal(inspectSession(file).status,'missing')
  fs.writeFileSync(file,'{}')
  assert.equal(inspectSession(file).status,'invalid')
})
test('distinguishes wrong domain, expiration and anonymous cookies',t=>{
  const {file}=fixture(t,header+row('LOGIN_INFO',0,'.notyoutube.com'))
  assert.equal(inspectSession(file).status,'no-youtube')
  fs.writeFileSync(file,header+row('LOGIN_INFO',1)+'\n'+row('SAPISID',1))
  assert.equal(inspectSession(file).status,'expired')
  fs.writeFileSync(file,header+row('VISITOR_INFO1_LIVE'))
  assert.equal(inspectSession(file).status,'no-login')
})
test('recognizes HttpOnly and Windows line endings, creates private copy without changing source',t=>{
  const data=header+'#HttpOnly_'+row('LOGIN_INFO')+'\n'+row('__Secure-3PAPISID')
  const {file,dir}=fixture(t,data.replace(/\n/g,'\r\n'))
  const result=prepareSession(file,dir)
  assert.equal(result.status,'ready')
  assert.deepEqual(result.args,['--cookies',path.join(dir,'session.txt')])
  assert.equal(fs.readFileSync(result.args[1],'utf8'),data)
  assert.equal(fs.readFileSync(file,'utf8'),data.replace(/\n/g,'\r\n'))
  if(process.platform!=='win32')assert.equal(fs.statSync(result.args[1]).mode&0o777,0o600)
})
test('invalid session is not passed and does not expose cookie values',t=>{
  const {file,dir}=fixture(t,header+row('VISITOR_INFO1_LIVE'))
  assert.deepEqual(prepareSession(file,dir),{status:'no-login',args:[]})
  assert.equal(fs.existsSync(path.join(dir,'session.txt')),false)
})
test('detects refusal and invalid/rotated login warnings',()=>{
  assert.equal(isLoginRefusal('Sign in to confirm you’re not a bot'),true)
  assert.equal(isLoginRefusal('The provided YouTube account cookies are no longer valid'),true)
  assert.equal(isLoginRefusal('HTTP Error 429'),false)
})
