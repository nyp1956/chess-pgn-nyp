import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movesWithinThreshold, positionBeforeMove, withAnalysisComment, isBestMoveThreshold } from '../src/analysis.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('keeps the moves within the threshold of the best move, and skips moves without a centipawn loss', () => {
  const moves = [
    { san: 'Nf3', cpLoss: 0 },
    { san: 'd4', cpLoss: 50 },
    { san: 'h4', cpLoss: 51 },
    { san: 'a4', cpLoss: null },
  ];
  assert.deepEqual(movesWithinThreshold(moves, 50).map((move) => move.san), ['Nf3', 'd4']);
  assert.deepEqual(movesWithinThreshold(moves, 0).map((move) => move.san), ['Nf3']);
});

test('finds the FEN before a move and its UCI notation', () => {
  assert.deepEqual(positionBeforeMove(START, ['e4', 'e5', 'Nf3'], 3), {
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    uci: 'g1f3',
  });
});

test('replaces the analysis line of a comment and keeps the other lines', () => {
  assert.equal(withAnalysisComment('Godt træk\n[analyse] gammel', 'ny'), 'Godt træk\n[analyse] ny');
  assert.equal(withAnalysisComment(undefined, 'ny'), '[analyse] ny');
});

test('accepts whole centipawn thresholds from 0 to 500 only', () => {
  assert.equal(isBestMoveThreshold(50), true);
  assert.equal(isBestMoveThreshold(501), false);
  assert.equal(isBestMoveThreshold(12.5), false);
  assert.equal(isBestMoveThreshold(-1), false);
});
