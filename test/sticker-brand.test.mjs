import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {brandSticker,stickerMetadata,GROUP_URL,SITE_URL} from '../sticker-brand.mjs'
const sharp=createRequire(import.meta.url)('sharp')
const animated=Buffer.from('UklGRh4EAABXRUJQVlA4WAoAAAACAAAAHwAAHwAAQU5JTQYAAAD/////AABBTk1GuAEAAAAAAAAAAB8AAB8AAPoAAAJWUDggoAEAADAKAJ0BKiAAIAA+kTiXR6WjIiEwCACwEglsAJ0yhH43nPDnxN/CXdEoA8gPW5znfeL/7l7Gfoc9KxMJiI5/w/LRmb9U0bilLTc6hlFOfgtQMTJiu702rrhpAAD+80PxPdzYUQqu/UhQ/7C3xWhiyrBdE5869+jL8zP5lmBy2/zF7+KFutZsaKvrMuWmBJTUfnJbZ3IlRV3yA67/V0k+jw8eW+95XssG22irWCTjDvz/+DVnr8ddHVodI/zYI4OF+PsaFoGtjRR0+Ixa8Tf5j72jl2P7gH01NXpDr3Avv6AmEeqtfHeBwfvtHEPCtJFnnCxc689iP1mwZRat93Rg3fyCcU9TytDN9NFkxji6yx5Ho0LmPOnnPy79/8cFSSjG6tdXfgKsNXtsT5uLL99EKz4DeKc4pCDuCr+J0yypf4nJPeDb+Jqu+sbzN/1zp/cdhiTvt7/C4opmSc1UXg5w7/JS5/HUfOK22hSBcvhnnaGqKj/41udjX69mWv41udjX7pGf/DtWCiPZUxcDhWjFx81PAO1/8GcS2JCf/BnCAAAAQU5NRqgAAAAAAAAAAAAIAAAKAAD6AAAAVlA4IJAAAAAUAwCdASoJAAsAAAA0JbACdLoA1DP9QKpR8oAGwBXc1gAA/vibwhL0l8RRGfsu5lE665WWRJ6nQ6o/WDt3b1afmeCfjNGxX3xOSNruPevvn/1as8BAOsaHdienF889/Wx8uhqmzV+b9Nd3/WVDDzbAmpv/j6K3qd/jXZMkkBIr/qKepZv24MuOP6OdVDoAAABBTk1GvgAAAAAAAAAAAAoAAAwAAPoAAABWUDggpgAAAHQCAJ0BKgsADQAAADQlsAJ0ugCTAAWbZZTus4QA/vfalVcY+rwpRmJ7jrwLd+Bw0ZjLWcGxz+/U3Sonx9VFNaaPL0bBhB0zJJRrb+yHI3snf9t2Pmvv/r9TLE33qca+xgvAuTbu78GW+rDd9QoF1aZG77+zfZb3/7m/wFSigtD/zRf/OZcfpk/6f90vv9b2f9o/2vfHM/495ofptbXnYxFBauSAAABBTk1GvAAAAAAAAAEAAAwAAAwAAPoAAABWUDggpAAAALQCAJ0BKg0ADQAAADQlsAJ0ugB+DJDABgAJsfAe+AD++qKJpqu7DXRuo7SfEaA/+GtAfIcXfW4fEGb2DZYotM6cKTfeL2UO+a5qurP4Gf0FZfnsrinPPqy995gX/x6u7Nf/ihEL/yfpm7bS52pftd0u+xCFfzEc5O5BcvPY+Zk6U/+aL/4m4P2P/xoYN2z+epvGP//g84zL0//Q378PCdiiKAAA','base64')
const decode=b=>sharp(b,{animated:true}).raw().toBuffer()
test('static lossy and transparent lossless stickers retain their pixels',async()=>{
 for(const lossless of [false,true]){
  const image=await sharp({create:{width:24,height:24,channels:4,background:{r:20,g:100,b:200,alpha:lossless?.5:1}}}).webp({lossless}).toBuffer()
  const branded=brandSticker(image),metadata=stickerMetadata(branded)
  assert.equal(metadata['sticker-pack-name'],'BOT Paneleiro')
  assert.ok(metadata['sticker-pack-publisher'].includes(GROUP_URL))
  assert.ok(metadata['sticker-pack-publisher'].includes(SITE_URL))
  assert.deepEqual(await decode(branded),await decode(image))
  assert.deepEqual(brandSticker(branded),branded)
 }
})
test('animated stickers maintain all frames and frame delays',async()=>{
 const branded=brandSticker(animated),before=await sharp(animated,{animated:true}).metadata(),after=await sharp(branded,{animated:true}).metadata()
 assert.ok(before.pages>1);assert.equal(after.pages,before.pages);assert.deepEqual(after.delay,before.delay)
 assert.deepEqual(await decode(branded),await decode(animated))
})
test('take preserves selected publisher and pack with exactly one pair of links',()=>{
 const first=brandSticker(animated,{pack:'Meu pacote',author:'Guilherme'}),again=brandSticker(first),data=stickerMetadata(again)
 assert.equal(data['sticker-pack-name'],'Meu pacote')
 assert.ok(data['sticker-pack-publisher'].startsWith('Guilherme\n'))
 assert.equal(data['sticker-pack-publisher'].split(GROUP_URL).length,2)
 assert.equal(data['sticker-pack-publisher'].split(SITE_URL).length,2)
 assert.deepEqual(first,again)
})
test('rejects invalid input instead of sending an invalid sticker',()=>assert.throws(()=>brandSticker(Buffer.from('bad')),/WebP/))
