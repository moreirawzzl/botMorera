import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import music from '../hiyuki/arquivos/js/musicas.js'
import {publicVideo,stickerLink,downloadStickerVideo} from '../sticker-links.mjs'

test('accepts public video post formats and removes tracking',()=>{
  for(const [url,platform] of [
    ['https://www.instagram.com/reel/A_b1/?igsh=abc','Instagram'],
    ['https://youtube.com/shorts/H58vbez_m4E','YouTube'],
    ['https://m.facebook.com/watch/?v=123','Facebook'],
    ['https://www.facebook.com/share/r/Test/','Facebook'],
    ['https://vm.tiktok.com/Ab12/','TikTok'],
    ['https://x.com/test/status/123','X'],
    ['https://www.reddit.com/r/test/comments/abc/test/','Reddit'],
    ['https://vimeo.com/123','Vimeo']
  ]) {
    const post=publicVideo(url)
    assert.equal(post.platform,platform)
    assert.ok(!post.url.includes('igsh'))
  }
  assert.equal(publicVideo('https://youtu.be/H58vbez_m4E?t=2').url,'https://www.youtube.com/watch?v=H58vbez_m4E')
})
test('limits incoming URLs and accepts a quoted text link',()=>{
  for(const url of ['http://vimeo.com/123','https://vimeo.com.evil.example/123','https://x.com/home','https://facebook.com/login','https://a:b@vimeo.com/123'])assert.equal(publicVideo(url),null)
  const url='https://vimeo.com/123'
  assert.equal(stickerLink('',{conversation:url}),url)
  assert.equal(stickerLink('',{extendedTextMessage:{text:url}}),url)
  assert.equal(stickerLink('inteira'),null)
})
test('reads downloader output and removes temporary files after success or failure',async t=>{
  let dir,fail=false
  t.mock.method(music,'runDownloader',async args=>{
    dir=path.dirname(args[args.indexOf('-o')+1])
    assert.equal(args.at(-1),'https://vimeo.com/123')
    fs.writeFileSync(path.join(dir,'clip.mp4'),'sample')
    if(fail)throw Error('refused')
  })
  assert.equal((await downloadStickerVideo('https://vimeo.com/123')).toString(),'sample')
  assert.ok(!fs.existsSync(dir))
  fail=true
  await assert.rejects(downloadStickerVideo('https://vimeo.com/123'),/Vimeo/)
  assert.ok(!fs.existsSync(dir))
})
