function setting(env,name,fallback,limit) {
  const value=String(env[name]??'').trim()
  return (value||fallback).slice(0,limit)
}

function secureUrl(value) {
  try {
    const url=new URL(String(value||'').trim())
    if(url.protocol!=='https:'||url.username||url.password)return ''
    return url.toString()
  } catch {
    return ''
  }
}

export function getShopProduct(env=process.env) {
  return {
    name:setting(env,'BOT_SHOP_PRODUCT_NAME','BOT Paneleiro',100),
    price:setting(env,'BOT_SHOP_PRODUCT_PRICE','A combinar',80),
    description:setting(env,'BOT_SHOP_PRODUCT_DESCRIPTION','Bot para WhatsApp com recursos de entretenimento, utilidades e administração de grupos.',1000),
    imageUrl:secureUrl(env.BOT_SHOP_PRODUCT_IMAGE_URL),
    videoUrl:secureUrl(env.BOT_SHOP_PRODUCT_VIDEO_URL),
    siteUrl:secureUrl(env.BOT_SHOP_SITE_URL)
  }
}

export function formatShopProduct(product=getShopProduct()) {
  const lines=[
    '🛒 '+product.name,
    '💰 Valor: '+product.price,
    '📝 '+product.description
  ]
  lines.push(product.siteUrl
    ? '🔗 Página de compra: '+product.siteUrl
    : '🔗 Página de compra: será adicionada quando o site estiver disponível.')
  if(!product.imageUrl)lines.push('📷 Foto do produto ainda não disponível.')
  if(!product.videoUrl)lines.push('🎥 Vídeo do produto ainda não disponível.')
  return lines.join('\n')
}

export async function sendShopProduct(sock,jid,{product=getShopProduct(),quoted}={}) {
  const options=quoted?{quoted}:{}
  await sock.sendMessage(jid,{text:formatShopProduct(product)},options)

  for(const [url,type,label,missing] of [
    [product.imageUrl,'image','📷 Foto do BOT Paneleiro.','foto'],
    [product.videoUrl,'video','🎥 Vídeo do BOT Paneleiro.','vídeo']
  ]) {
    if(!url)continue
    try {
      await sock.sendMessage(jid,{[type]:{url},caption:label},options)
    } catch {
      await sock.sendMessage(jid,{text:'Não consegui carregar a '+missing+' do produto agora.'},options).catch(()=>{})
    }
  }
}
