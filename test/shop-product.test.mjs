import test from 'node:test'
import assert from 'node:assert/strict'
import {formatShopProduct,getShopProduct,sendShopProduct} from '../shop-product.mjs'

test('configura uma apresentação de vendas sem inventar preço ou links',()=>{
 const product=getShopProduct({})
 assert.equal(product.name,'BOT Paneleiro')
 assert.equal(product.price,'A combinar')
 assert.match(formatShopProduct(product),/Página de compra: será adicionada/)
 assert.match(formatShopProduct(product),/Foto do produto ainda não disponível/)
 assert.match(formatShopProduct(product),/Vídeo do produto ainda não disponível/)
})

test('lê os dados e aceita somente links HTTPS sem credenciais',()=>{
 const product=getShopProduct({
  BOT_SHOP_PRODUCT_NAME:'Plano Completo',
  BOT_SHOP_PRODUCT_PRICE:'R$ 49,90',
  BOT_SHOP_PRODUCT_DESCRIPTION:'Administração e entretenimento.',
  BOT_SHOP_PRODUCT_IMAGE_URL:'https://loja.example/produto.jpg',
  BOT_SHOP_PRODUCT_VIDEO_URL:'http://loja.example/produto.mp4',
  BOT_SHOP_SITE_URL:'https://loja.example/comprar'
 })
 assert.equal(product.name,'Plano Completo')
 assert.equal(product.price,'R$ 49,90')
 assert.equal(product.imageUrl,'https://loja.example/produto.jpg')
 assert.equal(product.videoUrl,'')
 assert.equal(product.siteUrl,'https://loja.example/comprar')
})

test('envia a descrição, a foto e o vídeo no privado',async()=>{
 const sent=[],quoted={key:{id:'msg'}}
 const product={name:'BOT Paneleiro',price:'A combinar',description:'Descrição do produto.',imageUrl:'https://loja.example/foto.jpg',videoUrl:'https://loja.example/video.mp4',siteUrl:'https://loja.example/comprar'}
 const sock={sendMessage:async(...args)=>sent.push(args)}
 await sendShopProduct(sock,'5511999999999@s.whatsapp.net',{product,quoted})
 assert.match(sent[0][1].text,/Descrição do produto/)
 assert.equal(sent[0][1].text.includes('Foto do produto ainda não disponível.'),false)
 assert.deepEqual(sent.slice(1).map(([,content])=>Object.keys(content).filter(key=>['image','video'].includes(key))),[['image'],['video']])
 assert.equal(sent[1][1].image.url,product.imageUrl)
 assert.equal(sent[2][1].video.url,product.videoUrl)
 assert.equal(sent[0][2].quoted,quoted)
})

test('continua a resposta e sinaliza quando uma mídia não carregar',async()=>{
 const sent=[],product={name:'BOT Paneleiro',price:'A combinar',description:'',imageUrl:'https://loja.example/foto.jpg',videoUrl:'',siteUrl:''}
 const sock={sendMessage:async(jid,content)=>{if(content.image)throw Error('indisponível');sent.push({jid,content})}}
 await sendShopProduct(sock,'5511999999999@s.whatsapp.net',{product})
 assert.equal(sent.length,2)
 assert.match(sent[1].content.text,/Não consegui carregar a foto/)
})
