import fs from 'node:fs'
import path from 'node:path'

const sha = /^[a-f0-9]{40}$/i

export function normalizeGitOutput(output) {
  return String(output ?? '').trimEnd()
}

// The suite must not see the bot's own settings or credentials.
const systemVariables = new Set(['PATH', 'PATHEXT', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LANGUAGE', 'TZ', 'TMP', 'TEMP', 'TMPDIR',
  'LD_LIBRARY_PATH', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'USERPROFILE', 'USERNAME', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA',
  'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS'])
export function testEnvironment(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => systemVariables.has(name.toUpperCase()) || /^LC_/i.test(name)))
}

export function failedTests(output) {
  const names = [...String(output ?? '').matchAll(/^\s*(?:✖|not ok \d+ -) (.+?)(?: \([\d.]+ms\))?\r?$/gm)]
    .map(match => match[1].trim()).filter(name => name !== 'failing tests:')
  return [...new Set(names)]
}

function validPending(value) {
  return value && sha.test(value.before || '') && sha.test(value.after || '') && value.before !== value.after &&
    typeof value.tested === 'boolean' && (value.configBackup === null || typeof value.configBackup === 'string') &&
    (value.stashSha === undefined || value.stashSha === null || sha.test(value.stashSha))
}

export function createUpdateSafety({ git, install, runTests, configFile, stateFile }) {
  let pending
  try {
    const value = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    if (!validPending(value)) throw Error('Registro de atualização pendente inválido.')
    pending = value
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  function persist(value) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true })
    const temporary = stateFile + '.tmp'
    fs.writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 })
    fs.renameSync(temporary, stateFile)
  }

  function clear() {
    fs.rmSync(stateFile, { force: true })
    pending = undefined
  }

  function restoreConfig(backup) {
    if (backup === null) return
    const temporary = configFile + '.rollback.tmp'
    fs.mkdirSync(path.dirname(configFile), { recursive: true })
    fs.writeFileSync(temporary, Buffer.from(backup, 'base64'), { mode: 0o600 })
    try { fs.renameSync(temporary, configFile) }
    catch {
      fs.rmSync(configFile, { force: true })
      fs.renameSync(temporary, configFile)
    }
  }

  async function verifyRollbackTree(record) {
    const dirty = (await git('status', '--porcelain', '--untracked-files=no')).split(/\r?\n/).filter(Boolean)
    for (const line of dirty) {
      if (line.slice(3) !== 'hiyuki/database/config.json' || line.slice(0, 3) !== ' M ') {
        throw Error('Rollback cancelado: há alterações rastreadas feitas após a atualização.')
      }
      const current = fs.existsSync(configFile) ? fs.readFileSync(configFile).toString('base64') : null
      if (current !== record.configBackup) {
        throw Error('Rollback cancelado: config.json foi alterado depois da atualização.')
      }
    }
  }

  async function prepare() {
    if (pending) return { error: 'Há uma atualização aguardando a confirmação de conexão. Reinicie ou aguarde a verificação antes de tentar novamente.' }
    if (await git('branch', '--show-current') !== 'main') return { error: 'A branch local precisa ser main.' }

    const dirty = (await git('status', '--porcelain', '--untracked-files=no')).split(/\r?\n/).filter(Boolean)
    const allowedLocal = new Set(['hiyuki/database/config.json', 'bot.mjs', 'paneleiro.mjs'])
    const unsafeDirty = dirty.filter(line => !allowedLocal.has(line.slice(3)) || line.slice(0, 3) !== ' M ')
    if (unsafeDirty.length) {
      const files = [...new Set(unsafeDirty.map(line => line.slice(3).replace(/^.* -> /, '')))]
      return { error: 'Existem alterações locais rastreadas em: ' + files.slice(0, 8).join(', ') + (files.length > 8 ? ' e mais ' + (files.length - 8) + ' arquivo(s)' : '') + '. Atualização cancelada para preservar seus arquivos.' }
    }

    await git('fetch', 'origin', 'main')
    const before = await git('rev-parse', 'HEAD')
    const remote = await git('rev-parse', 'FETCH_HEAD')
    const [ahead, behind] = (await git('rev-list', '--left-right', '--count', before + '...' + remote)).split(/\s+/).map(Number)
    if (ahead > 0 && behind === 0) return { version: before.slice(0, 8), updated: false, ahead }
    if (ahead > 0 && behind > 0) return { error: 'A main local e a remota têm commits próprios. Integre a divergência manualmente; nenhum reset foi executado.' }
    if (ahead === 0 && behind === 0) return { version: before.slice(0, 8), updated: false, ahead: 0 }

    const configBackup = fs.existsSync(configFile) ? fs.readFileSync(configFile).toString('base64') : null
    const sourceEdits = dirty.some(line => ['bot.mjs', 'paneleiro.mjs'].includes(line.slice(3)))
    let stashSha = null
    if (sourceEdits) {
      const previousStash = await git('stash', 'list', '-1', '--format=%H')
      await git('stash', 'push', '-m', 'bot-paneleiro-auto-update-local-backup', '--', 'bot.mjs', 'paneleiro.mjs')
      stashSha = await git('stash', 'list', '-1', '--format=%H')
      if (!stashSha || stashSha === previousStash) throw Error('Não consegui criar backup das alterações locais de bot.mjs/paneleiro.mjs.')
    }
    let after, stage = 'aplicar a atualização'
    try {
      const remaining = (await git('status', '--porcelain', '--untracked-files=no')).split(/\r?\n/).filter(Boolean)
      if (remaining.some(line => line.slice(3) !== 'hiyuki/database/config.json' || line.slice(0, 3) !== ' M ')) throw Error('O backup local não deixou a árvore de trabalho limpa.')
      await git('merge', '--ff-only', 'FETCH_HEAD')
      after = await git('rev-parse', 'HEAD')
      const record = { before, after, configBackup, stashSha, tested: false }
      if (!validPending(record)) throw Error('Não consegui validar o registro de rollback.')
      persist(record)
      pending = record
      stage = 'instalar as dependências'
      await install()
      stage = 'rodar os testes'
      await runTests()
      record.tested = true
      persist(record)
      pending = record
      return { version: after.slice(0, 8), updated: true, ahead: 0, backedUpFiles: stashSha ? ['bot.mjs', 'paneleiro.mjs'] : [] }
    } catch (error) {
      if (after) {
        try {
          if (await git('rev-parse', 'HEAD') !== after) throw Error('A HEAD mudou durante a atualização; rollback automático cancelado.')
          await verifyRollbackTree({ before, after, configBackup })
          await git('reset', '--hard', before)
          restoreConfig(configBackup)
          if (stashSha) await git('stash', 'apply', stashSha)
          clear()
          await install()
        } catch (rollbackError) {
          throw Error('A atualização falhou e o rollback também falhou. O backup local continua guardado no Git stash. Verifique o CMD antes de reiniciar: ' + rollbackError.message)
        }
      } else if (stashSha) {
        try { await git('stash', 'apply', stashSha) }
        catch (restoreError) { throw Error('A atualização não foi aplicada e o backup local continua no Git stash, mas não consegui restaurá-lo automaticamente: ' + restoreError.message) }
      }
      const failed = stage === 'rodar os testes' ? failedTests(error.stdout) : []
      const reason = 'Falha ao ' + stage + '.' + (failed.length ? ' Testes que falharam: ' + failed.slice(0, 3).join('; ') + (failed.length > 3 ? ' e mais ' + (failed.length - 3) : '') + '.' : '') +
        (after ? ' Voltei à versão anterior.' : '')
      throw Object.assign(Error((after ? 'Os testes ou a instalação falharam; voltei à versão anterior. ' : 'Não foi possível aplicar a atualização. ') + error.message),
        { reason, stdout: error.stdout, stderr: error.stderr })
    }
  }

  function matches(version) {
    return Boolean(pending && typeof version === 'string' && pending.after.startsWith(version))
  }

  function confirm(version) {
    if (!matches(version)) return false
    clear()
    return true
  }

  async function rollback() {
    if (!pending) return { rolledBack: false }
    const record = pending
    if (await git('branch', '--show-current') !== 'main') throw Error('Rollback cancelado: a branch local não é main.')
    if (await git('rev-parse', 'HEAD') !== record.after) throw Error('Rollback cancelado: a HEAD mudou depois da atualização.')
    await verifyRollbackTree(record)
    await git('reset', '--hard', record.before)
    restoreConfig(record.configBackup)
    if (record.stashSha) await git('stash', 'apply', record.stashSha)
    clear()
    await install()
    return { rolledBack: true, version: record.before.slice(0, 8) }
  }

  async function resumePreflight() {
    if (!pending || pending.tested) return { tested: true, rolledBack: false }
    try {
      if (await git('rev-parse', 'HEAD') !== pending.after) throw Error('A HEAD não corresponde à atualização pendente.')
      await install()
      await runTests()
      pending = { ...pending, tested: true }
      persist(pending)
      return { tested: true, rolledBack: false }
    } catch (error) {
      try {
        const result = await rollback()
        return { tested: false, rolledBack: true, version: result.version, error: error.message }
      } catch (rollbackError) {
        throw Error('A verificação retomada falhou e o rollback também foi interrompido: ' + rollbackError.message)
      }
    }
  }

  return { prepare, matches, confirm, rollback, resumePreflight, get pending() { return pending || null } }
}
