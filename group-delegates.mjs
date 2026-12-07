import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { jidNormalizedUser } from '@whiskeysockets/baileys'

const file = new URL('./hiyuki/database/delegados-grupo.json', import.meta.url)
const validId = id => /^\d+@(s\.whatsapp\.net|lid)$/.test(id)
const validGroup = id => typeof id === 'string' && id.endsWith('@g.us') && id.length < 256
const normalize = id => {
  try { return jidNormalizedUser(String(id || '')) } catch { return '' }
}

export const groupDelegateCommands = Object.freeze(['addaura', 'tiraraura', 'distribuiraura', 'mute', 'unmute', 'resenha', 'ping'])

function read() {
  if (!fs.existsSync(file)) return {}
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Arquivo de delegações por grupo inválido.')
  for (const [group, row] of Object.entries(data)) {
    if (!validGroup(group) || !row || !Array.isArray(row.ids) || !Array.isArray(row.commands)) throw Error('Arquivo de delegações por grupo inválido.')
    if (!row.ids.length || row.ids.some(id => typeof id !== 'string' || !validId(normalize(id)))) throw Error('Identidade inválida na delegação por grupo.')
    if (!row.commands.length || row.commands.some(name => !groupDelegateCommands.includes(name))) throw Error('Comando inválido na delegação por grupo.')
  }
  return data
}

function save(data) {
  const dir = new URL('./hiyuki/database/', import.meta.url)
  fs.mkdirSync(dir, { recursive: true })
  const temp = new URL('./hiyuki/database/delegados-grupo.' + randomUUID() + '.tmp', import.meta.url)
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 })
  fs.renameSync(temp, file)
}

function normalizeIds(ids) {
  return [...new Set((ids || []).map(normalize).filter(validId))]
}

export function getGroupDelegate(group) {
  if (!validGroup(group)) return null
  const row = read()[group]
  return row ? { ids: [...row.ids], commands: [...row.commands] } : null
}

export function setGroupDelegate(group, ids, commands) {
  const normalized = normalizeIds(ids)
  const selected = [...new Set((commands || []).map(name => String(name).toLowerCase()))]
  if (!validGroup(group) || !normalized.length || !selected.length || selected.some(name => !groupDelegateCommands.includes(name))) {
    throw Error('Delegação por grupo inválida.')
  }
  const data = read()
  data[group] = { ids: normalized, commands: selected }
  save(data)
  return { ids: normalized, commands: selected }
}

export function removeGroupDelegate(group) {
  if (!validGroup(group)) return false
  const data = read()
  const existed = Object.hasOwn(data, group)
  if (existed) {
    delete data[group]
    save(data)
  }
  return existed
}

async function aliases(sock, values) {
  const ids = new Set(normalizeIds(values))
  const mapping = sock?.signalRepository?.lidMapping
  for (const id of [...ids]) {
    try {
      const alias = normalize(id.endsWith('@lid')
        ? await mapping?.getPNForLID?.(id)
        : await mapping?.getLIDForPN?.(id))
      if (validId(alias)) ids.add(alias)
    } catch {}
  }
  return ids
}

export async function isGroupDelegate(sock, group, key, sender, command) {
  if (!validGroup(group) || !groupDelegateCommands.includes(command)) return false
  const row = getGroupDelegate(group)
  if (!row || (!row.commands.includes(command)&&command!=='ping')) return false

  const senderIds = await aliases(sock, [sender, key?.participant, key?.participantAlt])
  if (row.ids.some(id => senderIds.has(normalize(id)))) return true

  try {
    const metadata = await sock.groupMetadata(group)
    const participant = metadata.participants.find(member =>
      [member.id, member.lid, member.phoneNumber].filter(Boolean)
        .some(id => senderIds.has(normalize(id))))
    if (!participant) return false
    const participantIds = await aliases(sock, [participant.id, participant.lid, participant.phoneNumber])
    return row.ids.some(id => participantIds.has(normalize(id)))
  } catch {
    return false
  }
}
