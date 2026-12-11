// Lançador: o painel roda /home/container/supervisor.mjs, mas o bot está em /home/container/bot-paneleiro/.
import {execSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('./bot-paneleiro/',import.meta.url))
if(!existsSync(dir+'supervisor.mjs')){console.error('[Lançador] supervisor.mjs não encontrado em '+dir+' — confira o nome da pasta.');process.exit(1)}
process.chdir(dir)
if(existsSync('.env'))process.loadEnvFile('.env')
const run=cmd=>execSync(cmd,{stdio:'inherit',cwd:dir})
if(process.env.AUTO_UPDATE==='1'&&existsSync('.git')){
 try{run('git pull --ff-only')}catch{console.error('[Lançador] git pull falhou; seguindo com a versão atual.')}
}
if(!existsSync('node_modules/@whiskeysockets/baileys')){
 console.log('[Lançador] Instalando dependências do bot...')
 run('npm ci --no-audit --no-fund')
}
console.log('[Lançador] Iniciando o bot em '+dir)
await import('./bot-paneleiro/supervisor.mjs')
