import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameResponsePgn, openingSourceFromGameResponse } from '../src/game-response.js';

const response = {
  game: { pgn: '[Event "x"]\n\n*', opening_name: 'Sicilian Defense', opening_eco: 'B20', played_on: '2024-03-05' },
  moves: [
    { id: 11, parent_move_id: null, ply: 1, is_mainline: true, is_analysed: 1, eval: '0.3', opening_name: 'King Pawn', opening_eco: 'C20', best_moves: [{ uci: 'g8f6', score_cp: -20 }] },
    { id: 12, parent_move_id: null, ply: 1, is_mainline: false, eval: '1.0', opening_name: null, opening_eco: null },
    { id: 13, parent_move_id: 11, ply: 2, is_mainline: true, eval: null, opening_name: null, opening_eco: null, best_moves: null },
  ],
  start_best_moves: [{ uci: 'e2e4', score_cp: 25 }],
};

test('game response becomes setOpenings input with the main line only', () => {
  const source = openingSourceFromGameResponse(response);

  assert.deepEqual(source.game, { name: 'Sicilian Defense', eco: 'B20' });
  assert.deepEqual(source.extra, ['2024.03.05']);
  assert.deepEqual(source.moves, [
    { ply: 0, analysed: true, replies: [{ move: 'e2e4', evaluation: 25 }] },
    {
      ply: 1,
      moveId: 11,
      name: 'King Pawn',
      eco: 'C20',
      evaluation: 3,
      replies: [{ move: 'g8f6', evaluation: -20 }],
      analysed: true,
    },
    { ply: 2, moveId: 13, name: null, eco: null, evaluation: null, replies: [], analysed: false },
  ]);
});

test('game response marks analysed moves, where is_analysed is 1 or true, and keeps the stored replies of every move', () => {
  const source = openingSourceFromGameResponse({
    ...response,
    moves: [
      { id: 11, parent_move_id: null, ply: 1, is_mainline: true, is_analysed: 1, eval: '0.3', best_moves: [{ uci: 'g8f6', score_cp: -20 }] },
      { id: 13, parent_move_id: 11, ply: 2, is_mainline: true, is_analysed: true, eval: null, best_moves: [{ uci: 'b8c6', score_cp: 5 }] },
      { id: 14, parent_move_id: 13, ply: 3, is_mainline: true, is_analysed: 0, eval: '0.2', best_moves: [{ uci: 'f1c4', score_cp: 30 }] },
      { id: 15, parent_move_id: 14, ply: 4, is_mainline: true, is_analysed: '0', eval: '0.1', best_moves: [{ uci: 'd2d4', score_cp: 10 }] },
    ],
  });

  const byPly = (ply) => source.moves.find((move) => move.ply === ply);
  assert.equal(byPly(1).analysed, true);
  assert.deepEqual(byPly(1).replies, [{ move: 'g8f6', evaluation: -20 }]);
  assert.equal(byPly(2).analysed, true);
  assert.equal(byPly(3).analysed, false);
  assert.deepEqual(byPly(3).replies, [{ move: 'f1c4', evaluation: 30 }]);
  assert.equal(byPly(4).analysed, false);
  assert.deepEqual(byPly(4).replies, [{ move: 'd2d4', evaluation: 10 }]);
});

test('game response counts plies along the main line, even when the backend numbers them from the game move', () => {
  const source = openingSourceFromGameResponse({
    game: { opening_name: null, opening_eco: null, played_on: null },
    moves: [
      { id: 21, parent_move_id: null, ply: 61, is_mainline: true, eval: '0.1', best_moves: null },
      { id: 22, parent_move_id: 21, ply: 62, is_mainline: true, eval: '0.2', best_moves: null },
      { id: 23, parent_move_id: 21, ply: 62, is_mainline: false, eval: '0.9', best_moves: null },
    ],
  });

  assert.deepEqual(source.moves.map((move) => [move.ply, move.moveId]), [[1, 21], [2, 22]]);
});

test('game response without pgn builds the PGN from game and the flat moves, with variations', () => {
  const pgn = gameResponsePgn({
    game: {
      pgn: null, event_name: 'Club', site: 'Elsinore', played_on: '2024-03-05', round_label: '1',
      white_player: 'A', black_player: 'B', result: '*', start_fen: null,
    },
    moves: [
      { id: 1, parent_move_id: null, ply: 1, is_mainline: 1, from_square: 12, to_square: 28, promotion: 0 }, // 1.e4
      { id: 2, parent_move_id: 1, ply: 2, is_mainline: 1, from_square: 52, to_square: 36, promotion: 0 }, // 1...e5
      { id: 3, parent_move_id: 1, ply: 2, is_mainline: 0, from_square: 50, to_square: 34, promotion: 0 }, // 1...c5
      { id: 4, parent_move_id: 2, ply: 3, is_mainline: 1, from_square: 6, to_square: 21, promotion: 0 }, // 2.Nf3
    ],
  });

  assert.equal(pgn, [
    '[Event "Club"]',
    '[Site "Elsinore"]',
    '[Date "2024.03.05"]',
    '[Round "1"]',
    '[White "A"]',
    '[Black "B"]',
    '[Result "*"]',
    '',
    '1. e4 e5 ( 1... c5 ) 2. Nf3 *',
    '',
  ].join('\n'));
});

test('game response without pgn from a non-standard start gives SetUp and FEN headers', () => {
  const startFen = '4k3/8/8/8/8/8/8/4K2R b K - 0 1';
  const pgn = gameResponsePgn({
    game: { pgn: null, event_name: null, played_on: null, result: '1-0', start_fen: startFen },
    moves: [{ id: 1, parent_move_id: null, ply: 1, is_mainline: 1, from_square: 60, to_square: 59, promotion: 0 }],
  });

  assert.match(pgn, /\[SetUp "1"\]\n\[FEN "4k3\/8\/8\/8\/8\/8\/8\/4K2R b K - 0 1"\]/);
  assert.match(pgn, /\[Event "\?"\]/);
  assert.match(pgn, /\[Date "\?\?\?\?\.\?\?\.\?\?"\]/);
  assert.match(pgn, /\n\n1\.\.\. Kd8 1-0\n$/);
});

test('game response without pgn writes extra_headers as tags, skipping FEN and SetUp', () => {
  const pgn = gameResponsePgn({
    game: {
      pgn: null, event_name: 'Club', played_on: '2024-03-05', result: '*', start_fen: null,
      extra_headers: { WhiteElo: '1465', BlackElo: null, ECO: 'A00', FEN: 'ignored', SetUp: '0' },
    },
    moves: [],
  });

  assert.match(pgn, /\[Result "\*"\]\n\[WhiteElo "1465"\]\n\[ECO "A00"\]\n\n\*\n$/);
  assert.doesNotMatch(pgn, /BlackElo|FEN|SetUp "0"/);
});

test('game response keeps a stored pgn as it is', () => {
  assert.equal(gameResponsePgn({ game: { pgn: '[Event "x"]\n\n*' }, moves: [] }), '[Event "x"]\n\n*');
});

test('game response without start replies has no start position entry', () => {
  const source = openingSourceFromGameResponse({ ...response, start_best_moves: [] });

  assert.equal(source.moves.some((move) => move.ply === 0), false);
});
