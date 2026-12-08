import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionRequiresAdmin } from '../group-permissions.mjs';

const aliases = new Map([
  ['fig', 'sticker'],
  ['sticker', 'sticker'],
  ['jogodavelha', 'velha'],
  ['velha', 'velha']
]);
const canonicalize = name => aliases.get(name) || name;

test('permissão de administrador configurada no alias protege o comando original', () => {
  assert.equal(permissionRequiresAdmin('sticker', { fig: 'admins' }, canonicalize), true);
});

test('permissão de administrador configurada no comando original protege o alias', () => {
  assert.equal(permissionRequiresAdmin('fig', { sticker: 'admins' }, canonicalize), true);
});

test('aliases diferentes do mesmo comando compartilham a regra mais restritiva', () => {
  assert.equal(permissionRequiresAdmin('sticker', { fig: 'all', sticker: 'admins' }, canonicalize), true);
  assert.equal(permissionRequiresAdmin('fig', { fig: 'admins', sticker: 'all' }, canonicalize), true);
});

test('permissão all e regras de outros comandos não bloqueiam o comando', () => {
  assert.equal(permissionRequiresAdmin('fig', { fig: 'all', velha: 'admins' }, canonicalize), false);
});

test('entrada inválida ou sem regra não exige administrador', () => {
  assert.equal(permissionRequiresAdmin('fig', null, canonicalize), false);
  assert.equal(permissionRequiresAdmin('', { fig: 'admins' }, canonicalize), false);
  assert.equal(permissionRequiresAdmin('fig', ['admins'], canonicalize), false);
});
