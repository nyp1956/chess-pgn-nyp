import { Chess } from 'chess.js';

// Analysis results saved as PGN comments start with these texts, so a new result replaces the earlier one.
export const ANALYSIS_COMMENT_PREFIX = '[analyse] ';
export const BEST_MOVES_COMMENT_PREFIX = '[bedste] ';
export const DEFAULT_BEST_MOVE_THRESHOLD = 50;
export const BEST_MOVE_THRESHOLD_LIMIT = 500;

export const isBestMoveThreshold = (value) => Number.isInteger(value) && value >= 0 && value <= BEST_MOVE_THRESHOLD_LIMIT;

// The moves whose centipawn loss is within thresholdCp of the best move. Moves outside the engine's top lines have no
// centipawn loss, so they are left out.
export function movesWithinThreshold(moves, thresholdCp) {
  return moves.filter((move) => move.cpLoss !== null && move.cpLoss <= thresholdCp);
}

// The FEN of the position before the move at ply (1-based) of a line, and that move in UCI notation (e.g. e2e4).
export function positionBeforeMove(startFen, sans, ply) {
  const chess = new Chess(startFen);
  sans.slice(0, ply - 1).forEach((san) => chess.move(san));
  const fen = chess.fen();
  return { fen, uci: chess.move(sans[ply - 1]).lan };
}

// Replaces the line with the prefix in a comment and keeps the rest of the comment.
export function withAnalysisComment(comment, analysisText, prefix = ANALYSIS_COMMENT_PREFIX) {
  const kept = String(comment ?? '').split('\n').filter((line) => !line.startsWith(prefix));
  return [...kept, prefix + analysisText].join('\n').trim();
}
