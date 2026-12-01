import fs from 'node:fs'

const config = JSON.parse(fs.readFileSync(new URL('./hiyuki/database/config.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''))
const configured = process.env.BOT_OWNER_NUMBERS || process.env.BOT_OWNER_NUMBER || config.NumeroDoDono
const numbers = [...new Set(String(configured).split(/[,\n;]+/).map(value => {
  let number = value.replace(/\D/g, '')
  if (number.length === 10 || number.length === 11) number = '55' + number
  if (!/^\d{12,15}$/.test(number)) throw Error('Número de dono inválido em BOT_OWNER_NUMBERS')
  return number
}))]

if (!numbers.length) throw Error('Configure pelo menos um número em BOT_OWNER_NUMBERS')

export const donosJid = numbers.map(number => number + '@s.whatsapp.net')
export const donoJid = donosJid[0]