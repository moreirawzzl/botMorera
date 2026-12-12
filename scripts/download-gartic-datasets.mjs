#!/usr/bin/env node
// Baixa os desenhos reais dos dois datasets e cria database/gartic-real/manifest.json.
// Gartic: imagens PNG + palavras reais. Quick, Draw!: vetores originais renderizados pelo sharp.
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const out=path.join(root,'hiyuki','database','gartic-real')
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'paneleiro-gartic-'))
await fs.mkdir(out,{recursive:true})
const manifest=[]
const pt={'airplane':'avião','apple':'maçã','backpack':'mochila','banana':'banana','basketball':'basquete','bear':'urso','bee':'abelha','bicycle':'bicicleta','bird':'pássaro','book':'livro','bread':'pão','bridge':'ponte','bus':'ônibus','butterfly':'borboleta','cake':'bolo','camera':'câmera','car':'carro','cat':'gato','cactus':'cacto','chair':'cadeira','clock':'relógio','cloud':'nuvem','computer':'computador','dog':'cachorro','dolphin':'golfinho','door':'porta','dragon':'dragão','duck':'pato','elephant':'elefante','eye':'olho','fish':'peixe','flower':'flor','frog':'sapo','guitar':'violão','hamburger':'hambúrguer','hat':'chapéu','house':'casa','ice cream':'sorvete','key':'chave','laptop':'notebook','lion':'leão','moon':'lua','motorbike':'moto','mountain':'montanha','mouse':'rato','mushroom':'cogumelo','octopus':'polvo','owl':'coruja','panda':'panda','pizza':'pizza','rabbit':'coelho','rainbow':'arco-íris','snake':'cobra','star':'estrela','sun':'sol','tree':'árvore','umbrella':'guarda-chuva','watermelon':'melancia','whale':'baleia','zebra':'zebra'}\nconst categories=['airplane','apple','backpack','banana','basketball','bear','bee','bicycle','bird','book','bread','bridge','bus','butterfly','cake','camera','car','cat','cactus','chair','clock','cloud','computer','dog','dolphin','door','dragon','duck','elephant','eye','fish','flower','frog','guitar','hamburger','hat','house','ice cream','key','laptop','lion','moon','motorbike','mountain','mouse','mushroom','octopus','owl','panda','pizza','rabbit','rainbow','snake','star','sun','tree','umbrella','watermelon','whale','zebra']
const slug=s=>s.replaceAll(' ','%20')
const safe=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
async function download(url){const r=await fetch(url,{headers:{'user-agent':'BOT-Paneleiro-dataset-installer'}});if(!r.ok)throw new Error('HTTP '+r.status+' ao baixar '+url);return Buffer.from(await r.arrayBuffer())}
try{
 console.log('[GARTIC] Baixando dataset oficial do repositório vanflux...')
 const zip=await download('https://github.com/vanflux/gartic-dataset/releases/download/v2/dataset.zip')
 const zipPath=path.join(tmp,'gartic.zip');await fs.writeFile(zipPath,zip)
 execFileSync('unzip',['-q',zipPath,'-d',path.join(tmp,'gartic')])
 async function findFile(dir,name){for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory()){const f=await findFile(p,name);if(f)return f}else if(e.name===name)return p}return null}
 const metaPath=await findFile(path.join(tmp,'gartic'),'metadata.json')
 if(!metaPath)throw new Error('metadata.json não encontrado no ZIP do Gartic')
 const meta=JSON.parse(await fs.readFile(metaPath,'utf8')),base=path.dirname(metaPath)
 for(const row of meta){if(!row?.word||!row?.image)continue;const source=path.resolve(base,row.image);try{await fs.access(source);const name='gartic-'+safe(row.id||row.word)+'-'+manifest.length+'.png',dest=path.join(out,name);await fs.copyFile(source,dest);manifest.push({source:'gartic.io',word:String(row.word),category:row.themeName||'Gartic',file:'hiyuki/database/gartic-real/'+name})}catch{}}
 console.log('[GARTIC] '+manifest.length+' desenhos reais importados.')
 console.log('[QUICKDRAW] Baixando amostras vetoriais de '+categories.length+' categorias...')
 let total=0
 for(const category of categories){
  try{
   const url='https://storage.googleapis.com/quickdraw_dataset/full/simplified/'+slug(category)+'.ndjson'
   const body=(await download(url)).toString('utf8'),rows=[]
   for(const line of body.split('\n')){if(!line)continue;try{const row=JSON.parse(line);if(row.recognized&&Array.isArray(row.drawing)){rows.push(row)}}catch{}}
   // Amostra aleatória sem duplicar e limita o tamanho local por categoria.
   for(const row of rows.sort(()=>Math.random()-.5).slice(0,35)){
    manifest.push({source:'google-quick-draw',word:String(row.word||category),answers:pt[category]?[pt[category]]:[],category:'Quick, Draw!',drawing:row.drawing})
    total++
   }
   console.log('[QUICKDRAW] '+category+': '+Math.min(35,rows.length)+' desenhos')
  }catch(error){console.warn('[QUICKDRAW] Pulando '+category+': '+error.message)}
 }
 await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify({version:1,generatedAt:new Date().toISOString(),drawings:manifest}))
 console.log('[OK] '+manifest.length+' desenhos disponíveis ('+total+' do Quick, Draw! + '+(manifest.length-total)+' do Gartic).')
 console.log('[OK] Manifesto: database/gartic-real/manifest.json')
}finally{await fs.rm(tmp,{recursive:true,force:true})}
