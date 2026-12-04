const fs = require('node:fs')
const path = require('node:path')

// Never log cookie values. These checks establish local file readiness, not
// whether YouTube currently accepts the session.
function inspectSession(file, now = Date.now()) {
  if (!file) return { status: 'missing' }
  let raw
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return { status: 'invalid' }
    raw = fs.readFileSync(file)
  } catch (e) {
    return { status: e.code === 'ENOENT' ? 'missing' : 'unreadable' }
  }
  const encoding = raw[0] === 0xff && raw[1] === 0xfe ? 'utf16le' : 'utf8'
  const jar = raw.toString(encoding).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!/^# (?:Netscape )?HTTP Cookie File(?:\n|$)/.test(jar)) return { status: 'invalid' }
  const names = new Set()
  let rows = 0
  for (let line of jar.split('\n')) {
    line = line.replace(/^#HttpOnly_/, '')
    if (!line || line.startsWith('#')) continue
    const fields = line.split('\t')
    if (fields.length !== 7) continue
    const [domain, , , , expiry, name, value] = fields
    if (!/(?:^|\.)youtube\.com$/i.test(domain) || !value || !/^\d+$/.test(expiry)) continue
    rows++
    if (Number(expiry) !== 0 && Number(expiry) <= now / 1000) continue
    names.add(name)
  }
  if (!rows) return { status: 'no-youtube' }
  if (!names.size) return { status: 'expired' }
  if (!names.has('LOGIN_INFO') || !['SAPISID', '__Secure-1PAPISID', '__Secure-3PAPISID'].some(n => names.has(n))) {
    return { status: 'no-login', jar }
  }
  return { status: 'ready', jar }
}

function prepareSession(file, dir) {
  const inspected = inspectSession(file)
  // Cookie names are only a diagnostic heuristic, not a reliable login check.
  // Pass structurally valid active jars unchanged and let yt-dlp validate access.
  if (!['ready','no-login'].includes(inspected.status)) return { status: inspected.status, args: [] }
  try {
    const target = path.join(dir, 'session.txt')
    fs.writeFileSync(target, inspected.jar, { mode: 0o600, flag: 'wx' })
    return { status: inspected.status, args: ['--cookies', target] }
  } catch {
    return { status: 'copy-failed', args: [] }
  }
}

const statusLabels = {
  missing: 'Arquivo de sessão não encontrado.',
  unreadable: 'Arquivo de sessão sem permissão de leitura.',
  invalid: 'Formato de sessão inválido; esperado Netscape.',
  'no-youtube': 'Arquivo sem cookies do YouTube.',
  expired: 'Cookies do YouTube expirados.',
  'no-login': 'Arquivo contém cookies ativos, mas a autenticação não pôde ser confirmada localmente; o downloader fará a validação.',
  'copy-failed': 'Não foi possível preparar a cópia privada da sessão.',
  ready: 'Sessão carregada no downloader; aceitação pelo YouTube ainda não confirmada.'
}

function isLoginRefusal(text) {
  return /sign in to confirm|confirm you.re not a bot|cookies are no longer valid|cookies.*expired|login required/i.test(text)
}
module.exports = { inspectSession, prepareSession, statusLabels, isLoginRefusal }
