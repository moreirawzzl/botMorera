import shared from './hiyuki/arquivos/js/shared-store.js';
if(!shared.enabled){console.error('BOT_SHARED_DB não está ativo.');process.exitCode=1}else try{await shared.ready()}catch(e){console.error(e.message);process.exitCode=1}
