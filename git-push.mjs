const SAFE_SOURCE_FILES = new Set(['bot.mjs', 'paneleiro.mjs'])
const LOCAL_CONFIG = 'hiyuki/database/config.json'

function lines(value) {
  return String(value || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

function parseStatus(output) {
  const files = []
  let skippedConfig = false
  for (const line of lines(output)) {
    if (line.length < 4) throw Error('Não consegui interpretar o estado do Git.')
    const state = line.slice(0, 2)
    const file = line.slice(3)
    if (file === LOCAL_CONFIG && state === ' M') {
      skippedConfig = true
      continue
    }
    if (!SAFE_SOURCE_FILES.has(file) || ![' M', 'M ', 'MM'].includes(state)) {
      throw Error('Há arquivos fora da lista segura ou operações de Git pendentes. Nada foi enviado.')
    }
    files.push(file)
  }
  return { files: [...new Set(files)], skippedConfig }
}

function parseAheadBehind(output) {
  const match = String(output || '').trim().match(/^(\d+)\s+(\d+)$/)
  if (!match) throw Error('Não consegui comparar a main local com a remota.')
  return { ahead: Number(match[1]), behind: Number(match[2]) }
}

export function createGitPublisher({ git }) {
  if (typeof git !== 'function') throw TypeError('Informe a função git.')
  return async function publish({ message = 'Atualização do BOT Paneleiro' } = {}) {
    const branch = await git('branch', '--show-current')
    if (branch !== 'main') return { ok: false, reason: 'branch' }

    await git('fetch', 'origin', 'main')
    const { ahead, behind } = parseAheadBehind(await git('rev-list', '--left-right', '--count', 'HEAD...origin/main'))
    if (behind > 0) return { ok: false, reason: 'behind', ahead, behind }

    const status = parseStatus(await git('status', '--porcelain=v1', '--untracked-files=all'))
    const stagedBefore = lines(await git('diff', '--cached', '--name-only'))
    if (stagedBefore.some(file => !SAFE_SOURCE_FILES.has(file))) {
      return { ok: false, reason: 'staged' }
    }

    if (status.files.length) await git('add', '--', ...status.files)
    const staged = lines(await git('diff', '--cached', '--name-only'))
    if (staged.some(file => !SAFE_SOURCE_FILES.has(file))) return { ok: false, reason: 'staged' }

    let committed = false
    if (staged.length) {
      const cleanMessage = String(message).replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 72) || 'Atualização do BOT Paneleiro'
      await git('-c', 'user.name=BOT Paneleiro', '-c', 'user.email=bot-paneleiro@users.noreply.github.com', 'commit', '-m', cleanMessage)
      committed = true
    }

    if (!committed && ahead === 0) return { ok: true, pushed: false, ahead: 0, skippedConfig: status.skippedConfig, files: [] }

    await git('push', 'origin', 'HEAD:refs/heads/main')
    const commit = await git('rev-parse', '--short', 'HEAD')
    return { ok: true, pushed: true, commit, ahead: ahead + Number(committed), skippedConfig: status.skippedConfig, files: staged }
  }
}
