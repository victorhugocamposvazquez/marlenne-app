import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterClientOptions, nameSearchRank, rankedTierStep } from '../lib/client-pick';
import type { ClientOption } from '../lib/types';

const clients: ClientOption[] = [
  { id: '1', full_name: 'Lucía Ferrer', phone: '600111222' },
  { id: '2', full_name: 'Alba Santamaría', phone: '600333444' },
  { id: '3', full_name: 'Carmen Ruiz', phone: null },
];

test('sin texto, salen todas las clientas', () => {
  assert.equal(filterClientOptions(clients, '').length, 3);
});

test('filtra por nombre sin importar acentos', () => {
  const r = filterClientOptions(clients, 'lucia');
  assert.deepEqual(r.map(c => c.id), ['1']);
});

test('Ana sale antes que Susana y Adriana', () => {
  const rows: ClientOption[] = [
    { id: 's', full_name: '~Susana Sanjurjo', phone: null },
    { id: 'd', full_name: 'Adriana', phone: null },
    { id: 'a', full_name: 'Ana López', phone: null },
    { id: 'm', full_name: 'María Ana', phone: null },
  ];
  assert.deepEqual(filterClientOptions(rows, 'ana').map(c => c.id), ['a', 'm', 'd', 's']);
  assert.equal(nameSearchRank('Ana López', 'ana'), 0);
  assert.equal(nameSearchRank('Adriana', 'ana'), 2);
});

test('la primera página no cuenta el fichero si ya hay quien empieza', () => {
  assert.equal(rankedTierStep(0, 40, 40), 'done');
  assert.equal(rankedTierStep(0, 3, 40), 'next');
  assert.equal(rankedTierStep(40, 0, 40), 'count');
});

test('filtra por teléfono a partir de 3 dígitos', () => {
  const r = filterClientOptions(clients, '6003');
  assert.deepEqual(r.map(c => c.id), ['2']);
});
