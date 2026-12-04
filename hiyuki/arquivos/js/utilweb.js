async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status});return r.json()}
module.exports={json}
