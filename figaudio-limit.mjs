export function reserveAudio(state, ids, now = Date.now()) {
  const limits = state.audioLimits ??= {}
  for (const [id, limit] of Object.entries(limits)) {
    if (limit.until <= now) delete limits[id]
  }
  const keys = [...ids].filter(Boolean)
  if (!keys.length) return {allowed:false}
  const active = keys.map(id => limits[id]).filter(Boolean).sort((a,b)=>b.until-a.until)[0]
  const entry = active || {until:now+120000, warned:false}
  const seconds = entry.warned ? 0 : Math.ceil((entry.until-now)/1000)
  if (active) entry.warned = true
  for (const id of keys) limits[id] = entry
  return {allowed:!active, seconds:active ? seconds : 0}
}
