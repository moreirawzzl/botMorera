import {randomUUID} from 'node:crypto'

export const GROUP_URL='https://chat.whatsapp.com/EwqOuH0gVrtHhEqWAYuOKD'
export const SITE_URL='https://site-bot-kappa.vercel.app/'
const DESCRIPTION='Grupo oficial: '+GROUP_URL+'\nSite: '+SITE_URL
const SUFFIX='\n\n'+DESCRIPTION
const DEFAULT_NAME='BOT Paneleiro'
const LIMIT=1024*1024

function chunk(type,data){
 const header=Buffer.alloc(8);header.write(type,0,4,'ascii');header.writeUInt32LE(data.length,4)
 return Buffer.concat([header,data,data.length%2?Buffer.alloc(1):Buffer.alloc(0)])
}
function chunks(webp){
 if(!Buffer.isBuffer(webp)||webp.length<12||webp.toString('ascii',0,4)!=='RIFF'||webp.toString('ascii',8,12)!=='WEBP'||webp.readUInt32LE(4)+8!==webp.length)throw Error('Figurinha WebP inválida')
 const out=[]
 for(let offset=12;offset<webp.length;){
  if(offset+8>webp.length)throw Error('WebP truncado')
  const type=webp.toString('ascii',offset,offset+4),size=webp.readUInt32LE(offset+4),end=offset+8+size+(size%2)
  if(end>webp.length)throw Error('WebP truncado')
  out.push({type,data:webp.subarray(offset+8,offset+8+size),raw:webp.subarray(offset,end)})
  offset=end
 }
 return out
}
function readMetadata(data){
 if(!data||data.length<22||data.toString('ascii',0,2)!=='II'||data.readUInt16LE(10)!==0x5741)return {}
 try{
  const start=data.readUInt32LE(18),length=data.readUInt32LE(14)
  if(start<22||length>data.length-start)return {}
  const value=JSON.parse(data.toString('utf8',start,start+length))
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{}
 }catch{return {}}
}
export function stickerMetadata(webp){return readMetadata(chunks(webp).find(c=>c.type==='EXIF')?.data)}
function exif(metadata){
 const data=Buffer.from(JSON.stringify(metadata))
 const header=Buffer.from([0x49,0x49,0x2a,0,8,0,0,0,1,0,0x41,0x57,7,0,0,0,0,0,22,0,0,0])
 header.writeUInt32LE(data.length,14)
 return Buffer.concat([header,data])
}
function extendedHeader(parts){
 const existing=parts.find(c=>c.type==='VP8X')
 if(existing){
  if(existing.data.length!==10)throw Error('Cabeçalho WebP inválido')
  const data=Buffer.from(existing.data);data[0]|=0x08;return chunk('VP8X',data)
 }
 const lossy=parts.find(c=>c.type==='VP8 '),lossless=parts.find(c=>c.type==='VP8L')
 let width,height,alpha=false
 if(lossy&&lossy.data.length>=10&&lossy.data.subarray(3,6).equals(Buffer.from([0x9d,0x01,0x2a]))){
  width=lossy.data.readUInt16LE(6)&0x3fff;height=lossy.data.readUInt16LE(8)&0x3fff
 }else if(lossless&&lossless.data.length>=5&&lossless.data[0]===0x2f){
  const bits=lossless.data.readUInt32LE(1)
  width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;alpha=Boolean(bits&0x10000000)
 }else throw Error('Imagem WebP sem tamanho válido')
 if(!width||!height)throw Error('Imagem WebP sem tamanho válido')
 const data=Buffer.alloc(10);data[0]=0x08|(alpha?0x10:0);data.writeUIntLE(width-1,4,3);data.writeUIntLE(height-1,7,3)
 return chunk('VP8X',data)
}
// Modify only the RIFF metadata: never recompress pixels, animation or audio.
export function brandSticker(webp,{pack,author}={}){
 const parts=chunks(webp),old=readMetadata(parts.find(c=>c.type==='EXIF')?.data)
 const publisher=typeof author==='string'?author:typeof old['sticker-pack-publisher']==='string'&&old['sticker-pack-publisher']?old['sticker-pack-publisher']:DEFAULT_NAME
 const metadata={...old,
  'sticker-pack-id':pack!==undefined||author!==undefined?'bot-paneleiro-'+randomUUID():old['sticker-pack-id']||'bot-paneleiro',
  'sticker-pack-name':pack??(old['sticker-pack-name']||DEFAULT_NAME),
  'sticker-pack-publisher':publisher.endsWith(SUFFIX)?publisher:publisher+SUFFIX,
  'sticker-pack-description':DESCRIPTION,
  emojis:Array.isArray(old.emojis)?old.emojis:['']
 }
 const items=[extendedHeader(parts)],tag=chunk('EXIF',exif(metadata))
 let inserted=false
 for(const item of parts){
  if(item.type==='EXIF'||item.type==='VP8X')continue
  if(item.type==='XMP '&&!inserted){items.push(tag);inserted=true}
  items.push(item.raw)
 }
 if(!inserted)items.push(tag)
 const body=Buffer.concat([Buffer.from('WEBP'),...items]),header=Buffer.alloc(8)
 header.write('RIFF',0);header.writeUInt32LE(body.length,4)
 const result=Buffer.concat([header,body])
 if(result.length>LIMIT)throw Error('Figurinha acima do limite de 1 MB após adicionar os créditos.')
 return result
}
