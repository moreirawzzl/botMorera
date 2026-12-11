import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const candidates = [
  '/home/container/bot-paneleiro/supervisor.mjs',
  path.join(process.cwd(), 'bot-paneleiro', 'supervisor.mjs'),
  '/home/container/supervisor.mjs',
  path.join(process.cwd(), 'supervisor.mjs')
]

const supervisor = candidates.find(file => fs.existsSync(file))
if (!supervisor) {
  console.error('Supervisor não encontrado. Caminhos verificados:', candidates.join(' | '))
  process.exit(1)
}

console.log('Iniciando BOT Paneleiro pelo supervisor:', supervisor)
process.env.AUTO_UPDATE = '1'
await import(pathToFileURL(supervisor).href)
