const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

const file = path.resolve(__dirname, '../../database/progresso-jogadores.json')
const tasks = [
  { id: 'quiz', title: 'Vença uma rodada do quiz', event: 'quiz_win' },
  { id: 'forca', title: 'Resolva uma rodada da forca', event: 'forca_win' },
  { id: 'daily', title: 'Resgate sua recompensa diária', event: 'daily_claim' },
  { id: 'figurinha', title: 'Salve uma figurinha na coleção', event: 'sticker_saved' }
]

function read() {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

function save(data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', JSON.stringify(data))
  fs.renameSync(file + '.tmp', file)
}

function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date())
}

function getPlayer(data, groupId, userId) {
  const group = data[groupId] || (data[groupId] = {})
  return group[userId] || (group[userId] = {
    stats: { quizWins: 0, forcaWins: 0, dailyClaims: 0, bestStreak: 0, stickersSaved: 0, stars: 0 },
    mission: null
  })
}

function getMission(player, groupId, userId, day) {
  if (!player.mission || player.mission.day !== day) {
    const hash = createHash('sha256').update(groupId + '\0' + userId + '\0' + day).digest()
    const task = tasks[hash.readUInt32BE(0) % tasks.length]
    player.mission = { day, task: task.id, done: false }
  }
  const task = tasks.find(item => item.id === player.mission.task) || tasks[0]
  return { day, id: task.id, title: task.title, done: player.mission.done === true }
}

function achievements(stats) {
  const all = [
    { id: 'first-win', title: 'Primeira vitória', description: 'Vença um quiz ou uma rodada da forca.', unlocked: stats.quizWins + stats.forcaWins >= 1 },
    { id: 'quiz', title: 'Quizzeiro', description: 'Vença 5 rodadas do quiz.', unlocked: stats.quizWins >= 5 },
    { id: 'forca', title: 'Mestre da forca', description: 'Vença 5 rodadas da forca.', unlocked: stats.forcaWins >= 5 },
    { id: 'streak', title: 'Uma semana firme', description: 'Mantenha uma sequência diária de 7 dias.', unlocked: stats.bestStreak >= 7 },
    { id: 'stickers', title: 'Figurinheiro', description: 'Salve 10 figurinhas na coleção.', unlocked: stats.stickersSaved >= 10 },
    { id: 'missions', title: 'Caçador de missões', description: 'Conclua 10 missões diárias.', unlocked: stats.stars >= 10 }
  ]
  return all.map(item => ({ ...item, unlocked: Boolean(item.unlocked) }))
}

function profile(groupId, userId) {
  const data = read()
  const player = getPlayer(data, groupId, userId)
  const mission = getMission(player, groupId, userId, today())
  save(data)
  return { stats: { ...player.stats }, mission, achievements: achievements(player.stats) }
}

function record(groupId, userId, event, detail = {}) {
  const data = read()
  const player = getPlayer(data, groupId, userId)
  const stats = player.stats
  for (const key of ['quizWins', 'forcaWins', 'dailyClaims', 'bestStreak', 'stickersSaved', 'stars']) {
    if (!Number.isSafeInteger(stats[key]) || stats[key] < 0) stats[key] = 0
  }
  const before = new Set(achievements(stats).filter(item => item.unlocked).map(item => item.id))
  if (event === 'quiz_win') stats.quizWins++
  if (event === 'forca_win') stats.forcaWins++
  if (event === 'daily_claim') {
    stats.dailyClaims++
    stats.bestStreak = Math.max(stats.bestStreak, Number(detail.streak) || 0)
  }
  if (event === 'sticker_saved') stats.stickersSaved++

  const mission = getMission(player, groupId, userId, today())
  let missionCompleted = false
  if (!mission.done && tasks.find(item => item.id === mission.id)?.event === event) {
    player.mission.done = true
    stats.stars++
    missionCompleted = true
  }
  save(data)
  const newAchievements = achievements(stats).filter(item => item.unlocked && !before.has(item.id))
  return { missionCompleted, stars: stats.stars, newAchievements }
}

module.exports = { profile, record }
