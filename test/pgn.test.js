import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePgn, parseMoveText, formatPgn, isShownComment, lineFens, recordMove, removeMovesAfter, findBranch, routeTo, boardPly, linePosition } from '../src/pgn.js';

const SAMPLE = `[Event "Testturnering"]
[White "Hvid, Anna"]
[Black "Sort, Bo"]
[Result "1-0"]

1. e4 e5 {Klassisk svar} 2. Nf3 (2. f4 exf4 (2... d5)) 2... Nc6 $1 3. Bb5 1-0`;

test('parses headers, result and the main line', () => {
  const [game] = parsePgn(SAMPLE);
  assert.equal(game.headers.White, 'Hvid, Anna');
  assert.equal(game.headers.Event, 'Testturnering');
  assert.equal(game.result, '1-0');
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.equal(game.line.moves[1].color, 'b');
  assert.equal(game.line.moves[2].moveNumber, 2);
});

test('accepts Danish piece letters and stores English SAN', () => {
  const [game] = parsePgn('1. e4 e5 2. Sf3 Nc6 3. Lb5 a6 4. La4 Sf6 5. O-O');
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O']);
});

test('lineFens gives the start position and the position after each move', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const fens = lineFens(parseMoveText('1. e4 e5 2. Nf3', start));
  assert.equal(fens.length, 4);
  assert.equal(fens[0], start);
  assert.equal(fens[1].split(' ')[0], 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
  assert.equal(fens[3].split(' ')[0], 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R');
  assert.equal(fens[3].split(' ')[1], 'b');
});

test('comments from the removed move analysis are not shown', () => {
  assert.equal(isShownComment('[analyse] Bedste svar: Nf3 (+0,4)'), false);
  assert.equal(isShownComment('[bedste] Nf3, Bc4'), false);
  assert.equal(isShownComment('Klassisk svar'), true);
  assert.equal(isShownComment(undefined), false);
});

test('attaches variations to the move they replace, including nested ones', () => {
  const [game] = parsePgn(SAMPLE);
  const nf3 = game.line.moves[2];
  assert.equal(nf3.variations.length, 1);
  const variation = nf3.variations[0];
  assert.equal(variation.startFen, nf3.fenBefore);
  assert.deepEqual(variation.moves.map((m) => m.san), ['f4', 'exf4']);
  assert.equal(variation.moves[0].variations.length, 0);
  const exf4 = variation.moves[1];
  assert.deepEqual(exf4.variations[0].moves.map((m) => m.san), ['d5']);
});

test('a FEN header sets the start position', () => {
  const fen = '8/P7/8/8/8/8/8/k6K w - - 0 1';
  const [game] = parsePgn(`[FEN "${fen}"]\n[SetUp "1"]\n\n1. a8=Q+ Kb2 *`);
  assert.equal(game.line.startFen, fen);
  assert.equal(game.line.moves[0].san, 'a8=Q+');
  assert.equal(game.result, '*');
});

test('splits multiple games in one file', () => {
  const games = parsePgn(`${SAMPLE}\n\n[Event "Anden"]\n\n1. d4 d5 0-1`);
  assert.equal(games.length, 2);
  assert.equal(games[1].headers.Event, 'Anden');
  assert.deepEqual(games[1].line.moves.map((m) => m.san), ['d4', 'd5']);
});

test('comments and NAGs are stored on the move they follow', () => {
  const [sample] = parsePgn(SAMPLE);
  assert.equal(sample.line.moves[1].comment, 'Klassisk svar');
  assert.deepEqual(sample.line.moves[3].nags, [1]);

  const [game] = parsePgn('[Event "Test"]\n\n{Indledning} 1. e4! $14 {Kongefløjen} e5?! 2. Nf3 $1 $10 ; kommentar\n*');
  assert.equal(game.line.comment, 'Indledning');
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3']);
  assert.deepEqual(game.line.moves[0].nags, [1, 14]);
  assert.equal(game.line.moves[0].comment, 'Kongefløjen');
  assert.deepEqual(game.line.moves[1].nags, [6]);
  assert.equal(game.line.moves[1].comment, undefined);
  assert.deepEqual(game.line.moves[2].nags, [1, 10]);
});

test('formatPgn writes comments, NAGs and variations in PGN form', () => {
  const [game] = parsePgn('[Event "Test"]\n\n{Indledning} 1. e4! $14 {Kongefløjen} ( 1. d4 d5 ) 1... e5?! 2. Nf3 $1 $10 *');
  const written = formatPgn(game.line, { Event: 'Test' }, game.result);
  assert.equal(written.split('\n\n')[1].trim(), '{Indledning} 1. e4! $14 {Kongefløjen} ( 1. d4 d5 ) 1... e5?! 2. Nf3! $10 *');
});

test('formatPgn output is read back to the same line, also from a FEN start', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const [game] = parsePgn(`[FEN "${fen}"]\n[SetUp "1"]\n\n2. Nf3 Nc6 ( 2... d6 3. d4 ) 3. Bb5 $18 *`);
  const written = formatPgn(game.line, { Event: 'Test', FEN: 'ignored' }, '1-0');
  assert.match(written, /\[FEN "rnbqkbnr/);
  assert.match(written, /\[Result "1-0"\]/);
  const [again] = parsePgn(written);
  assert.deepEqual(again.line, game.line);
  assert.equal(again.result, '1-0');
});

test('an illegal move reports the move and the position', () => {
  assert.throws(() => parsePgn('1. e4 e4'), /illegal move "e4"/);
});

test('error messages follow the requested locale', () => {
  assert.throws(() => parsePgn('1. e4 e4', { locale: 'da' }), /ugyldigt træk "e4"/);
});

test('an unbalanced variation is rejected', () => {
  assert.throws(() => parsePgn('1. e4 (1. d4 e5'), /missing "\)"/);
  assert.throws(() => parsePgn('1. e4 ) e5'), /without a matching "\("/);
});

test('a variation without a preceding move is rejected', () => {
  assert.throws(() => parsePgn('(1. d4)'), /preceding move/);
});

test('parseMoveText reads a typed variation from a given position', () => {
  const start = parsePgn('1. e4 e5')[0].line.moves[0].fenBefore;
  const line = parseMoveText('1. e4 c5 (1... e6)', start);
  assert.equal(line.startFen, start);
  assert.deepEqual(line.moves.map((m) => m.san), ['e4', 'c5']);
  assert.equal(line.moves[1].variations[0].moves[0].san, 'e6');
});

test('a move that continues the line is appended', () => {
  const [game] = parsePgn('1. e4 e5');
  const result = recordMove(game.line, 2, 'Nf3');
  assert.equal(result.line, game.line);
  assert.equal(result.ply, 3);
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3']);
  assert.equal(game.line.moves[2].moveNumber, 2);
});

test('a different move in the middle becomes a variation of the move it replaces', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6');
  const { line, ply } = recordMove(game.line, 2, 'Bc4');
  assert.equal(ply, 1);
  assert.equal(line.startFen, game.line.moves[2].fenBefore);
  assert.deepEqual(line.moves.map((m) => m.san), ['Bc4']);
  assert.equal(game.line.moves[2].variations[0], line);
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3', 'Nc6']);
});

test('an alternative to the first move of a variation is a sibling of that variation', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  const first = recordMove(game.line, 4, 'Bc4').line;
  const second = recordMove(first, 0, 'Bd3', { root: game.line }).line;
  assert.deepEqual(game.line.moves[4].variations.map((v) => v.moves[0].san), ['Bc4', 'Bd3']);
  assert.equal(game.line.moves[4].variations[1], second);
  assert.equal(first.moves[0].variations.length, 0);
});

test('an alternative to the first move of a free variation is a free variation next to it', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  const free = parseMoveText('Bc4 Nf6', game.line.moves[4].fenBefore);
  const freeVariants = [free];
  const second = recordMove(free, 0, 'Bd3', { root: game.line, freeVariants }).line;
  assert.deepEqual(freeVariants.map((v) => v.moves[0].san), ['Bc4', 'Bd3']);
  assert.equal(freeVariants[1], second);
  assert.equal(free.moves[0].variations.length, 0);
  assert.equal(recordMove(free, 0, 'Bd3', { root: game.line, freeVariants }).line, second);
  assert.equal(freeVariants.length, 2);
});

test('playing an existing variation again reuses it', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6');
  const first = recordMove(game.line, 2, 'Bc4').line;
  const again = recordMove(game.line, 2, 'Bc4');
  assert.equal(again.line, first);
  assert.equal(game.line.moves[2].variations.length, 1);
});

test('a move after the end of a finished game becomes an end variation', () => {
  const [game] = parsePgn('1. e4 e5 *');
  const { line, ply } = recordMove(game.line, 2, 'Nf3', { finished: true });
  assert.equal(ply, 1);
  assert.ok(line.startFen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w'));
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5']);
  assert.deepEqual(line.moves.map((m) => m.san), ['Nf3']);
  assert.equal(game.line.endVariations.length, 1);
  assert.equal(recordMove(game.line, 2, 'Nf3', { finished: true }).line, line);
  assert.equal(game.line.endVariations.length, 1);
});

test('a move after the end of an unfinished game still extends the line', () => {
  const [game] = parsePgn('1. e4 e5');
  recordMove(game.line, 2, 'Nf3', { finished: false });
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5', 'Nf3']);
  assert.equal(game.line.endVariations, undefined);
});

test('playing the next move of the line just moves on', () => {
  const [game] = parsePgn('1. e4 e5');
  assert.deepEqual(recordMove(game.line, 0, 'e4'), { line: game.line, ply: 1 });
  assert.equal(game.line.moves.length, 2);
});

test('deleting after a position removes later moves with their variations and end variations', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 (2. f4) Nc6 *');
  const f4 = game.line.moves[2].variations[0];
  const endLine = recordMove(game.line, 4, 'Bc4', { finished: true }).line;
  const removed = removeMovesAfter(game.line, 2);
  assert.deepEqual(game.line.moves.map((m) => m.san), ['e4', 'e5']);
  assert.equal(game.line.endVariations, undefined);
  assert.equal(removed.size, 2);
  assert.ok(removed.has(f4));
  assert.ok(removed.has(endLine));
});

test('findBranch gives the ply and the list where a variation starts, including nested ones', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 (2. f4 exf4 (2... d5)) Nc6');
  const f4 = game.line.moves[2].variations[0];
  const d5 = f4.moves[1].variations[0];
  const top = findBranch(game.line, f4);
  assert.equal(top.line, game.line);
  assert.equal(top.ply, 2);
  assert.equal(top.list, game.line.moves[2].variations);
  const nested = findBranch(game.line, d5);
  assert.equal(nested.line, f4);
  assert.equal(nested.ply, 1);
  assert.equal(nested.list, f4.moves[1].variations);
  assert.equal(findBranch(game.line, { moves: [] }), null);
});

test('the board plays the route to a variation, and its positions map back to the lines they belong to', () => {
  const [game] = parsePgn('1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4)');
  const variation = game.line.moves[3].variations[0];
  const route = routeTo(game.line, variation);
  const sans = route.flatMap(({ line, count }) => line.moves.slice(0, count).map((move) => move.san));
  assert.deepEqual(sans, ['e4', 'e5', 'Nf3', 'd6', 'd4']);
  assert.equal(boardPly(route, variation, 2), 5);
  const atBranch = linePosition(route, 3);
  assert.equal(atBranch.line, game.line);
  assert.equal(atBranch.ply, 3);
  const afterD6 = linePosition(route, 4);
  assert.equal(afterD6.line, variation);
  assert.equal(afterD6.ply, 1);
  assert.equal(routeTo(game.line, { moves: [] }), null);
});

