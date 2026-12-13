const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const {featureEnabled,shouldDeliverAgendaItem}=require('../../../feature-flags.mjs')
const arquivo = path.join(__dirname, '../../database/agenda.json')
const handlers = new Map()
function registrarTipo(tipo, handler) { if (typeof tipo !== 'string' || typeof handler !== 'function') throw new TypeError('Agendamento inválido'); handlers.set(tipo, handler) }
function agendarEvento({id,from,instante,tipo,dados={}}) {
  if (!/^[a-z0-9_-]{1,100}$/i.test(id) || typeof from !== 'string' || !Number.isFinite(instante) || typeof tipo !== 'string') throw new TypeError('Evento agendado inválido')
  const agenda=ler(); agenda[id]={from,instante,tipo,dados}; salvar(agenda); return id
}
function cancelarEvento(id) { const agenda=ler(); if (!agenda[id]) return false; delete agenda[id]; salvar(agenda); return true }
const ler = () => fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {}
function salvar(agenda) {
  fs.writeFileSync(arquivo + '.tmp', JSON.stringify(agenda))
  fs.renameSync(arquivo + '.tmp', arquivo)
}
function horario(data, hora) {
  const [dia, mes, ano] = data.split('/')
  const iso = ano + '-' + mes + '-' + dia + 'T' + hora
  const instante = Date.parse(iso + ':00-03:00')
  return Number.isFinite(instante) && new Date(instante - 10800000).toISOString().slice(0,16) === iso ? instante : NaN
}
async function agendar({from, info, args, prefix, reply}) {
  const [data='', hora='', ...texto] = args
  const instante = horario(data,hora)
  if (!texto.length || !(instante > Date.now())) return reply('Use '+prefix+'agendar DD/MM/AAAA HH:MM mensagem, com um horário futuro de Brasília.')
  const id = createHash('sha256').update(from+'/'+info.key.id).digest('hex').slice(0,32).toUpperCase()
  const agenda = ler()
  if (!agenda[id]) {
    agenda[id] = {from, instante, texto:texto.join(' ')}
    salvar(agenda)
  }
  return reply('Agendado nesta conversa para '+data+' às '+hora+' (Brasília).')
}
let ocupado = false
async function entregar(sock) {
  if (!sock || ocupado) return
  ocupado = true
  try {
    for (const [id, item] of Object.entries(ler())) {
      if (item.instante > Date.now()) continue
      if (!shouldDeliverAgendaItem(item,featureEnabled('AGENDA_ENABLED'))) continue
      try {
        if (item.tipo) {
          const handler=handlers.get(item.tipo)
          if (!handler) continue
          await handler(sock,item)
        } else await sock.sendMessage(item.from,{text:item.texto},{messageId:id})
      } catch (error) { console.error('Agenda: falha ao entregar '+id+':',error.message); continue }
      const atual = ler()
      delete atual[id]
      salvar(atual)
    }
  } finally { ocupado = false }
}
registrarTipo('gartic-finish', (sock,item) => require('./paneleiro-desenho').finishScheduled(sock,item.from,item.dados?.gameId,item.instante))
module.exports = { agendar, entregar, horario, agendarEvento, cancelarEvento, registrarTipo }
