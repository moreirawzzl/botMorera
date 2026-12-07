import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {buildHealthReport,formatUptime}=require('../hiyuki/arquivos/js/health-check.js')

test('health report shows safe operational status without exposing credentials',()=>{
 const report=buildHealthReport({database:{ok:true,mode:'shared',revision:12},ffmpeg:{ok:true,version:'ffmpeg version 7.0'},version:'abc123\nprivate detail',uptime:3661,memory:{rss:10485760}})
 assert.match(report,/WhatsApp: ✅ conectado/)
 assert.match(report,/Banco de dados: ✅ compartilhado \(revisão 12\)/)
 assert.match(report,/Online: 1h 1min 1s/)
 assert.doesNotMatch(report,/private detail|password|secret/i)
})

test('health report clearly labels local database mode and missing media tools',()=>{
 const report=buildHealthReport({database:{ok:true,mode:'local'},ffmpeg:{ok:false},version:'v1',uptime:0,memory:{rss:0}})
 assert.match(report,/local; saldos não sincronizados/)
 assert.match(report,/FFmpeg: ⚠️ não encontrado/)
 assert.equal(formatUptime(-5),'0h 0min 0s')
})
