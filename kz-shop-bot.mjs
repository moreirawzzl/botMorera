import { createHash, randomUUID } from 'node:crypto';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const CODE_RE = /^KZ-[A-F0-9]{4}-[A-F0-9]{4}$/;
const DIRECT_JID_RE = /^(?:\d+(?::\d+)?@s\.whatsapp\.net|[A-Za-z0-9._-]+@lid)$/;
const timeout = (ms = 15000) => AbortSignal.timeout(ms);

export function detectReceiptBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || buffer.length > MAX_RECEIPT_BYTES) return null;
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return { kind: 'pdf', mime: 'application/pdf', ext: 'pdf' };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  return null;
}

function getMediaMessage(message, normalize) {
  const content = normalize ? normalize(message && message.message) : message && message.message;
  if (content && content.imageMessage) return { payload: message, content, kind: 'image' };
  if (content && content.documentMessage) return { payload: message, content, kind: 'document' };
  const context = content && content.extendedTextMessage && content.extendedTextMessage.contextInfo;
  const quoted = normalize ? normalize(context && context.quotedMessage) : context && context.quotedMessage;
  if (quoted && (quoted.imageMessage || quoted.documentMessage) && context && context.stanzaId) {
    return {
      payload: {
        key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant, fromMe: false },
        message: context.quotedMessage,
      },
      content: quoted,
      kind: quoted.imageMessage ? 'image' : 'document',
    };
  }
  return null;
}

export function createKzShopBot({ sock, downloadMediaMessage, normalizeMessageContent, resolveWhatsAppJid, logger = sock && sock.logger, env = process.env, fetchImpl = fetch }) {
  let auth = null;
  let loginPromise = null;
  let workerTimer = null;
  let workerBusy = false;
  let stopped = false;

  const url = String(env.BOT_SUPABASE_URL || '').replace(/\/$/, '');
  const key = String(env.BOT_SUPABASE_KEY || '');
  const email = String(env.BOT_KZ_DB_EMAIL || '');
  const password = String(env.BOT_KZ_DB_PASSWORD || '');
  const configured = Boolean(/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && key && email && password);

  async function accessToken(force = false) {
    if (!configured) throw new Error('KZ credentials missing');
    if (!force && auth && auth.expiresAt > Date.now() + 60000) return auth.token;
    if (loginPromise) return loginPromise;
    loginPromise = (async () => {
      const response = await fetchImpl(url + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
        signal: timeout(),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('KZ auth HTTP ' + response.status);
      const data = await response.json();
      if (!data.access_token || !data.expires_in) throw new Error('KZ auth token missing');
      auth = { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in) * 1000 };
      return auth.token;
    })();
    try { return await loginPromise; } finally { loginPromise = null; }
  }

  async function request(route, options = {}) {
    const method = options.method || 'POST';
    const retry = options.retry !== false;
    const body = options.body;
    const headers = options.headers || {};
    const token = await accessToken();
    const response = await fetchImpl(url + route, {
      method,
      headers: { apikey: key, Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : (Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body)),
      signal: timeout(options.timeoutMs || 15000),
      redirect: 'error',
    });
    if (response.status === 401 && retry) {
      await accessToken(true);
      return request(route, { ...options, retry: false });
    }
    if (!response.ok) throw new Error('KZ API HTTP ' + response.status);
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  const rpc = (name, args = {}) => request('/rest/v1/rpc/' + name, { body: args });

  async function downloadBuffer(message, content) {
    if (Number(content?.imageMessage?.fileLength || content?.documentMessage?.fileLength || 0) > MAX_RECEIPT_BYTES) throw new Error('receipt_too_large');
    if (typeof downloadMediaMessage !== 'function') throw new Error('Baileys downloader unavailable');
    const buffer = await downloadMediaMessage(message, 'buffer', {}, {
      logger,
      reuploadRequest: typeof sock.updateMediaMessage === 'function' ? sock.updateMediaMessage.bind(sock) : undefined,
    });
    if (!Buffer.isBuffer(buffer)) throw new Error('Media download failed');
    return buffer;
  }

  async function prepareReceipt(raw) {
    const detected = detectReceiptBuffer(raw);
    if (!detected) throw new Error('unsupported_receipt');
    if (detected.kind === 'pdf') return { bytes: raw, mime: 'application/pdf', ext: 'pdf' };
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default || sharpModule;
    const bytes = await sharp(raw, { failOn: 'error', limitInputPixels: 40000000 })
      .rotate()
      .resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
    if (bytes.length > MAX_RECEIPT_BYTES) throw new Error('receipt_too_large');
    return { bytes, mime: 'image/webp', ext: 'webp' };
  }

  async function uploadReceipt(bytes, mime, ext) {
    const path = 'bot/' + randomUUID() + '.' + ext;
    await request('/storage/v1/object/kz-receipts/' + path, {
      method: 'POST',
      body: bytes,
      headers: { 'content-type': mime, 'x-upsert': 'false' },
    });
    return path;
  }

  async function removeReceipt(path) {
    try { await request('/storage/v1/object/kz-receipts', { method: 'DELETE', body: { prefixes: [path] } }); }
    catch { /* clean-up is retried by private bucket retention procedures */ }
  }

  async function boundWhatsAppJid(message, fallback) {
    let resolved = fallback;
    if (typeof resolveWhatsAppJid === 'function') {
      try { resolved = await resolveWhatsAppJid(message) || fallback; } catch { resolved = fallback; }
    }
    return String(resolved || '').replace(/:\\d+@/, '@');
  }

  async function reply(jid, text, quoted) {
    await sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
  }

  async function consumeReceipt(code, jid, message, boundJidInput = null) {
    const boundJid = String(boundJidInput || await boundWhatsAppJid(message, jid)).replace(/:\\d+@/, '@');
    if (!CODE_RE.test(code) || !DIRECT_JID_RE.test(boundJid || '')) {
      await reply(jid, 'Não foi possível processar o pedido ou o comprovante. Confira o código e tente novamente.', message);
      return true;
    }
    let storedPath = null;
    try {
      const attachment = getMediaMessage(message, normalizeMessageContent);
      if (!attachment) return false;
      const original = await downloadBuffer(attachment.payload, attachment.content);
      if (original.length > MAX_RECEIPT_BYTES) throw new Error('unsupported_receipt');
      const file = await prepareReceipt(original);
      const hash = createHash('sha256').update(original).digest('hex');
      storedPath = await uploadReceipt(file.bytes, file.mime, file.ext);
      const result = await rpc('kz_submit_receipt', {
        p_order_code: code,
        p_whatsapp_jid: boundJid,
        p_storage_path: storedPath,
        p_sha256: hash,
      });
      if (!result || !result.ok || result.status === 'not_found') {
        await removeReceipt(storedPath);
        storedPath = null;
        await reply(jid, 'Não foi possível processar o pedido ou o comprovante. Confira o código e tente novamente.', message);
        return true;
      }
      if (result.status === 'rate_limited') {
        await removeReceipt(storedPath);
        storedPath = null;
        await reply(jid, 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.', message);
        return true;
      }
      await rpc('kz_clear_pending_confirmation', { p_whatsapp_jid: boundJid }).catch(() => false);
      if (result.status === 'em_analise') {
        await reply(jid, '✅ Comprovante recebido para o pedido ' + code + '.\n\nStatus: em análise. A equipe precisa conferir o valor no extrato bancário. A imagem, sozinha, não confirma o pagamento.', message);
      } else if (result.status === 'pago' || result.status === 'entregue') {
        await reply(jid, '✅ O pedido ' + code + ' já consta como ' + result.status + '. A entrega também está disponível em Minhas compras no site.', message);
      } else {
        await reply(jid, 'Comprovante recebido. Status atual do pedido ' + code + ': ' + String(result.status || 'em análise').replaceAll('_',' ') + '.', message);
      }
      return true;
    } catch (error) {
      if (storedPath) await removeReceipt(storedPath);
      if (error && error.message === 'unsupported_receipt') {
        await reply(jid, 'Envie JPG, PNG, WEBP ou PDF, com até 5 MB. Não consegui reconhecer o conteúdo real do arquivo.', message);
      } else {
        console.error('[KZ Store] Falha ao receber comprovante:', error && error.message || 'unknown');
        await reply(jid, 'Não consegui receber o comprovante agora. Tente novamente mais tarde ou use o suporte do site.', message);
      }
      return true;
    }
  }

  async function handleConfirm(message, commandText) {
    const jid = message && message.key && message.key.remoteJid;
    if (!DIRECT_JID_RE.test(jid || '')) {
      await reply(jid, 'O comando .confirmar funciona somente no privado do bot.', message);
      return true;
    }
    if (!configured) {
      await reply(jid, 'O recebimento de comprovantes está temporariamente indisponível. Use o botão de suporte na página do pedido.', message);
      return true;
    }
    const match = String(commandText || '').trim().match(/^\.confirmar\s+(KZ-[A-F0-9]{4}-[A-F0-9]{4})$/i);
    if (!match) {
      await reply(jid, 'Use .confirmar KZ-XXXX-XXXX. Você pode anexar a imagem/PDF na legenda ou responder à mídia com esse comando.', message);
      return true;
    }
    const code = match[1].toUpperCase();
    const boundJid = await boundWhatsAppJid(message, jid);
    if (getMediaMessage(message, normalizeMessageContent)) return consumeReceipt(code, jid, message, boundJid);
    try {
      const pending = await rpc('kz_set_pending_confirmation', { p_order_code: code, p_whatsapp_jid: boundJid });
      if (pending !== true) {
        await reply(jid, 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.', message);
        return true;
      }
      await reply(jid, 'Pedido ' + code + ' aguardando comprovante por até 10 minutos. Envie JPG, PNG, WEBP ou PDF (máximo 5 MB) nesta conversa.', message);
    } catch (error) {
      console.error('[KZ Store] Falha ao iniciar recebimento:', error && error.message || 'unknown');
      await reply(jid, 'Não consegui iniciar o recebimento agora. Tente novamente ou use o suporte do site.', message);
    }
    return true;
  }

  async function hasPending(jid, message) {
    const boundJid = message ? await boundWhatsAppJid(message, jid) : String(jid || '').replace(/:\\d+@/, '@');
    if (!configured || !DIRECT_JID_RE.test(boundJid || '')) return false;
    try { return Boolean(await rpc('kz_get_pending_confirmation', { p_whatsapp_jid: boundJid })); }
    catch { return false; }
  }

  async function handlePendingMedia(message, content) {
    const jid = message && message.key && message.key.remoteJid;
    if (!await hasPending(jid, message)) return false;
    const boundJid = await boundWhatsAppJid(message, jid);
    if (!DIRECT_JID_RE.test(boundJid)) return false;
    const pendingMessage = { ...message, message: content || message.message };
    if (!getMediaMessage(pendingMessage, normalizeMessageContent)) return false;
    try {
      const code = await rpc('kz_get_pending_confirmation', { p_whatsapp_jid: boundJid });
      if (!code) return false;
      return consumeReceipt(String(code).toUpperCase(), jid, pendingMessage, boundJid);
    } catch (error) {
      console.error('[KZ Store] Falha ao consultar comprovante pendente:', error && error.message || 'unknown');
      return false;
    }
  }

  async function claimAndDeliver() {
    if (workerBusy || stopped || !configured || !sock.user) return;
    workerBusy = true;
    let delivery = null;
    try {
      delivery = await rpc('kz_claim_delivery', {});
      if (!delivery || !delivery.order_id || !delivery.lease_token || !delivery.whatsapp_jid) return;
      const token = await accessToken();
      const response = await fetchImpl(url + '/storage/v1/object/authenticated/kz-deliverables/' + delivery.storage_path, {
        method: 'GET',
        headers: { apikey: key, Authorization: 'Bearer ' + token },
        signal: timeout(60000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Deliverable HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 100 * 1024 * 1024) throw new Error('invalid_deliverable_size');
      await sock.sendMessage(delivery.whatsapp_jid, {
        document: bytes,
        mimetype: delivery.mime_type || 'application/octet-stream',
        fileName: delivery.file_name || 'produto-kz',
        caption: '✅ Pagamento confirmado — pedido ' + delivery.code + '. Obrigado pela compra!',
      });
      const completed = await rpc('kz_complete_delivery', { p_order_id: delivery.order_id, p_lease_token: delivery.lease_token });
      if (completed !== true) throw new Error('delivery_commit_not_confirmed');
    } catch (error) {
      if (delivery && delivery.order_id && delivery.lease_token) {
        await rpc('kz_fail_delivery', {
          p_order_id: delivery.order_id,
          p_lease_token: delivery.lease_token,
          p_error_code: String(error && error.message || 'delivery_failed').replace(/[^a-zA-Z0-9_.-]/g,'_').slice(0,80),
        }).catch(() => false);
      }
      console.error('[KZ Store] Entrega interrompida; revisão manual necessária:', error && error.message || 'unknown');
    } finally {
      workerBusy = false;
    }
  }

  function startDeliveryWorker(intervalMs = 20000) {
    if (!configured || workerTimer) return;
    stopped = false;
    workerTimer = setInterval(() => { void claimAndDeliver(); }, Math.max(10000, intervalMs));
    workerTimer.unref && workerTimer.unref();
    void claimAndDeliver();
  }

  function stop() {
    stopped = true;
    if (workerTimer) clearInterval(workerTimer);
    workerTimer = null;
  }

  return { configured, handleConfirm, handlePendingMedia, hasPending, startDeliveryWorker, stop };
}
