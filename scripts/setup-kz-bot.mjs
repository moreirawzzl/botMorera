import { randomBytes } from 'node:crypto';

const base = String(process.env.BOT_SUPABASE_URL || '').replace(/\/$/, '');
const publishable = process.env.BOT_SUPABASE_KEY || '';
const serviceRole = process.env.KZ_SETUP_SERVICE_ROLE_KEY || '';

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)) throw new Error('BOT_SUPABASE_URL inválida.');
if (!publishable) throw new Error('BOT_SUPABASE_KEY ausente.');
if (!serviceRole) throw new Error('Defina KZ_SETUP_SERVICE_ROLE_KEY somente nesta sessão do PowerShell.');

function decodeRole(jwt) {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')).role; }
  catch { return null; }
}
if (decodeRole(serviceRole) !== 'service_role') throw new Error('A chave informada não é a service_role.');

async function adminApi(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method,
    headers: { apikey: serviceRole, Authorization: 'Bearer ' + serviceRole, 'content-type': 'application/json', Prefer: 'return=minimal' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Supabase admin API HTTP ' + response.status + ': ' + (await response.text()).slice(0, 300));
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

const existing = await adminApi('/rest/v1/kz_bot_accounts?select=user_id,label,active&label=eq.KZ%20Store%20delivery%20bot&active=eq.true');
if (Array.isArray(existing) && existing.length) {
  console.log('Já existe uma conta técnica KZ ativa. Nenhuma nova conta foi criada.');
  console.log('Recupere as credenciais armazenadas em local seguro; elas não podem ser exibidas novamente.');
  process.exit(0);
}

const suffix = randomBytes(8).toString('hex');
const email = 'kz-delivery-' + suffix + '@example.com';
const password = randomBytes(36).toString('base64url');
let userId;
try {
  const user = await adminApi('/auth/v1/admin/users', 'POST', {
    email,
    password,
    email_confirm: true,
    user_metadata: { name: 'KZ Store delivery bot' },
  });
  userId = user && user.id;
  if (!userId) throw new Error('Supabase não retornou o ID da conta técnica.');
  await adminApi('/rest/v1/kz_bot_accounts', 'POST', [{ user_id: userId, label: 'KZ Store delivery bot', active: true }]);
} catch (error) {
  if (userId) await adminApi('/auth/v1/admin/users/' + userId, 'DELETE').catch(() => undefined);
  throw error;
}

console.log('\nCONTA TÉCNICA KZ CRIADA. Guarde estas duas informações em local privado:');
console.log('BOT_KZ_DB_EMAIL=' + email);
console.log('BOT_KZ_DB_PASSWORD=' + password);
console.log('\nNão salve nem compartilhe a service_role. Apague KZ_SETUP_SERVICE_ROLE_KEY do ambiente após encerrar este terminal.');
