import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFen, checkSetup, parseFen, START_FEN } from '../src/setup-fen.js';

test('buildFen writes the start position and round-trips through parseFen', () => {
  const { board, turn, castling } = parseFen(START_FEN);
  assert.equal(board.e1, 'K');
  assert.equal(board.d8, 'q');
  assert.deepEqual(castling, ['K', 'Q', 'k', 'q']);
  assert.equal(buildFen({ board, turn, castling }), START_FEN);
});

test('buildFen drops castling rights when the king or rook is not on its start square', () => {
  const board = { e1: 'K', e8: 'k', a1: 'R', h8: 'r' };
  assert.equal(buildFen({ board, castling: ['K', 'Q', 'k', 'q'] }), '4k2r/8/8/8/8/8/8/R3K3 w Qk - 0 1');
});

test('buildFen writes empty squares as run lengths', () => {
  assert.equal(buildFen({ board: { e1: 'K', e8: 'k' }, turn: 'b' }), '4k3/8/8/8/8/8/8/4K3 b - - 0 1');
});

test('checkSetup accepts a position that can be played', () => {
  assert.equal(checkSetup({ board: { e1: 'K', e8: 'k' } }), null);
});

test('checkSetup rejects a position without a king of each colour', () => {
  assert.equal(checkSetup({ board: { e1: 'K' } }), 'invalid');
});

test('checkSetup rejects pawns on the first rank', () => {
  assert.equal(checkSetup({ board: { e1: 'K', e8: 'k', a1: 'P' } }), 'invalid');
});

test('checkSetup rejects a position where the side not to move is in check', () => {
  // White is to move, but the black king on e8 is attacked by the white rook on e2.
  assert.equal(checkSetup({ board: { e1: 'K', e8: 'k', e2: 'R' }, turn: 'w' }), 'check');
  assert.equal(checkSetup({ board: { e1: 'K', e8: 'k', e2: 'R' }, turn: 'b' }), null);
});
