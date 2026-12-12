import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {featureEnabled,shouldDeliverAgendaItem} from '../feature-flags.mjs';
const names=['PRIVATE_NOTICE_ENABLED','JOIN_RULES_ENABLED','AGENDA_ENABLED','AUTOSTICKER_ENABLED','AI_ENABLED'];
test('todas as cinco flags globais ficam desligadas quando ausentes',()=>{
 for(const name of names)assert.equal(featureEnabled(name,{}),false,name);
});
test('cada flag aceita somente habilitação explícita',()=>{
 for(const name of names){assert.equal(featureEnabled(name,{[name]:'true'}),true,name);assert.equal(featureEnabled(name,{[name]:'false'}),false,name);}
 assert.equal(featureEnabled('AI_ENABLED',{AI_ENABLED:'1'}),true);
 assert.equal(featureEnabled('AI_ENABLED',{AI_ENABLED:'yes'}),true);
 assert.equal(featureEnabled('AI_ENABLED',{AI_ENABLED:'enabled'}),false);
});
test('agenda desligada mantém lembretes comuns pendentes e libera o encerramento do Gartic',()=>{
 assert.equal(shouldDeliverAgendaItem({texto:'lembrete'},false),false);
 assert.equal(shouldDeliverAgendaItem({tipo:'outro-evento'},false),false);
 assert.equal(shouldDeliverAgendaItem({tipo:'gartic-finish'},false),true);
 assert.equal(shouldDeliverAgendaItem({texto:'lembrete'},true),true);
});
test('runtime conecta as flags às rotinas certas',()=>{
 const bot=fs.readFileSync(new URL('../bot.mjs',import.meta.url),'utf8');
 const agenda=fs.readFileSync(new URL('../hiyuki/arquivos/js/agenda.js',import.meta.url),'utf8');
 assert.match(bot,/PRIVATE_NOTICE_ENABLED&&!recentes/);
 assert.match(bot,/AUTOSTICKER_ENABLED&&autoSticker\.enabled/);
 assert.match(bot,/AI_ENABLED && !restricted/);
 assert.match(agenda,/shouldDeliverAgendaItem\(item,featureEnabled\('AGENDA_ENABLED'\)\)/);
});
