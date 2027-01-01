import { Chess } from 'chess.js';
import { DEFAULT_LOCALE, fromLocaleSan, translate } from './i18n.js';

const TAG = /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/y;
const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

// Standard NAGs: $1-$6 assess the move, $10 and $13-$19 assess the position. Symbols are the ones PGN writes after a move.
export const NAGS = Object.freeze([
  { nag: 1, symbol: '!', group: 'move' },
  { nag: 2, symbol: '?', group: 'move' },
  { nag: 3, symbol: '!!', group: 'move' },
  { nag: 4, symbol: '??', group: 'move' },
  { nag: 5, symbol: '!?', group: 'move' },
  { nag: 6, symbol: '?!', group: 'move' },
  { nag: 10, symbol: '=', group: 'position' },
  { nag: 13, symbol: '∞', group: 'position' },
  { nag: 14, symbol: '+=', group: 'position' },
  { nag: 15, symbol: '=+', group: 'position' },
  { nag: 16, symbol: '±', group: 'position' },
  { nag: 17, symbol: '∓', group: 'position' },
  { nag: 18, symbol: '+-', group: 'position' },
  { nag: 19, symbol: '-+', group: 'position' },
]);

// A move can have one move assessment and one position assessment, so a new NAG replaces the one of its group.
export function nagGroup(nag) {
  if (nag >= 1 && nag <= 6) return 'move';
  if (nag >= 10 && nag <= 19) return 'position';
  return null;
}

// Any NAG number has a text: the standard symbol, or $n as PGN writes it.
export function nagSymbol(nag) {
  return NAGS.find((entry) => entry.nag === nag)?.symbol ?? `$${nag}`;
}

const GLYPH_NAGS = new Map(NAGS.filter((entry) => entry.group === 'move').map((entry) => [entry.symbol, entry.nag]));

function startChess(fen, locale) {
  try {
    return fen ? new Chess(fen) : new Chess();
  } catch {
    throw new Error(translate(locale, 'pgn.invalidFen', { fen }));
  }
}

// A comment before the first move of a line belongs to its start position; otherwise it follows the last move.
function addComment(line, comment) {
  if (!comment) return;
  const target = line.moves.at(-1) ?? line;
  target.comment = target.comment ? `${target.comment} ${comment}` : comment;
}

function addNag(move, nag) {
  const group = nagGroup(nag);
  const kept = (move.nags ?? []).filter((existing) => existing !== nag && (group === null || nagGroup(existing) !== group));
  move.nags = [...kept, nag];
}

// Parses a PGN text into games. Each game is { headers, result, line }, where
// line = { startFen, comment?, moves: [{ san, color, moveNumber, fenBefore, variations: [line], comment?, nags? }] }.
// comment is the text in braces, and nags are numeric NAGs such as 1 for "!". Both are only set when present.
// locale only sets the language of error messages.
export function parsePgn(text, { locale = DEFAULT_LOCALE } = {}) {
  const games = [];
  let game = null;
  let pos = 0;

  const fail = (key, params) => {
    const message = translate(locale, key, params);
    throw new Error(translate(locale, 'pgn.error', { message, position: pos }));
  };

  const begin = (target) => {
    if (target.stack) return;
    const chess = startChess(target.headers.FEN, locale);
    target.line = { startFen: chess.fen(), moves: [] };
    target.stack = [{ line: target.line, chess }];
  };

  const ensureGame = () => {
    if (!game) {
      game = { headers: {}, result: null, line: null, stack: null };
      games.push(game);
    }
    begin(game);
    return game;
  };

  while (pos < text.length) {
    const ch = text[pos];

    if (/\s/.test(ch)) {
      pos++;
    } else if (ch === '{') {
      const end = text.indexOf('}', pos);
      if (end === -1) fail('pgn.comment');
      const comment = text.slice(pos + 1, end).trim();
      pos = end + 1;
      if (game) addComment(ensureGame().stack.at(-1).line, comment);
    } else if (ch === ';' || (ch === '%' && (pos === 0 || text[pos - 1] === '\n'))) {
      const end = text.indexOf('\n', pos);
      pos = end === -1 ? text.length : end + 1;
    } else if (ch === '[') {
      TAG.lastIndex = pos;
      const match = TAG.exec(text);
      if (!match) fail('pgn.tag');
      if (!game || game.stack) {
        game = { headers: {}, result: null, line: null, stack: null };
        games.push(game);
      }
      game.headers[match[1]] = match[2].replace(/\\(.)/g, '$1');
      pos = TAG.lastIndex;
    } else if (ch === '(') {
      pos++;
      const current = ensureGame();
      const last = current.stack.at(-1).line.moves.at(-1);
      if (!last) fail('pgn.variationStart');
      const line = { startFen: last.fenBefore, moves: [] };
      last.variations.push(line);
      current.stack.push({ line, chess: new Chess(last.fenBefore) });
    } else if (ch === ')') {
      pos++;
      if (!game?.stack || game.stack.length < 2) fail('pgn.unmatchedClose');
      game.stack.pop();
    } else {
      const start = pos;
      while (pos < text.length && !/[\s(){}[\];]/.test(text[pos])) pos++;
      const word = text.slice(start, pos);

      if (word.startsWith('$')) {
        const last = game?.stack?.at(-1).line.moves.at(-1);
        if (last && /^\$\d+$/.test(word)) addNag(last, Number(word.slice(1)));
        continue;
      }

      if (RESULTS.has(word)) {
        const current = ensureGame();
        if (current.stack.length === 1) {
          current.result = word;
          game = null;
        }
        continue;
      }

      const token = word.replace(/^\d+\.+/, '');
      const glyph = token.match(/[!?]+$/)?.[0] ?? '';
      const san = token.slice(0, token.length - glyph.length);
      if (!san) continue;

      const current = ensureGame();
      const { chess, line } = current.stack.at(-1);
      const move = {
        san: null,
        color: chess.turn(),
        moveNumber: chess.moveNumber(),
        fenBefore: chess.fen(),
        variations: [],
      };
      try {
        move.san = chess.move(fromLocaleSan(san)).san;
      } catch {
        fail('pgn.illegalMove', { san, fen: move.fenBefore });
      }
      if (GLYPH_NAGS.has(glyph)) addNag(move, GLYPH_NAGS.get(glyph));
      line.moves.push(move);
    }
  }

  for (const target of games) begin(target);
  const unclosed = games.find((target) => target.stack.length > 1);
  if (unclosed) throw new Error(translate(locale, 'pgn.unclosed'));

  return games.map(({ headers, result, line }) => ({ headers, result, line }));
}

// Parses bare move text (e.g. a variation typed by the user) from startFen.
export function parseMoveText(text, startFen, { locale } = {}) {
  const [game] = parsePgn(`[FEN "${startFen}"]\n${text}`, { locale });
  return game.line;
}

// Writes a game as PGN text: the headers, then the movetext with comments, NAGs and variations. A move assessment is
// written after its move (e4!) and the other NAGs as $n, which any PGN reader accepts. result is written as the game's
// result token, and anything other than 1-0, 0-1, 1/2-1/2 or * is written as *.
export function formatPgn(line, headers = {}, result = '*') {
  const token = RESULTS.has(result) ? result : '*';
  const tags = { ...headers };
  delete tags.FEN;
  delete tags.SetUp;
  if (line.startFen !== new Chess().fen()) {
    tags.FEN = line.startFen;
    tags.SetUp = '1';
  }
  tags.Result = token;
  const head = Object.entries(tags).map(([key, value]) => `[${key} "${String(value).replace(/[\\"]/g, '\\$&')}"]`);
  const tokens = [];
  writeMoves(line, tokens);
  tokens.push(token);
  return `${head.join('\n')}\n\n${tokens.join(' ')}\n`;
}

// Alternatives after the last move (endVariations) are not written: PGN has no place for them.
function writeMoves(line, tokens) {
  if (line.comment) tokens.push(`{${line.comment}}`);
  let numberNext = true;
  for (const move of line.moves) {
    const number = move.color === 'w' ? `${move.moveNumber}.` : (numberNext ? `${move.moveNumber}...` : null);
    const nags = move.nags ?? [];
    const suffix = nags.filter((nag) => nagGroup(nag) === 'move').map(nagSymbol).join('');
    const others = nags.filter((nag) => nagGroup(nag) !== 'move').map((nag) => `$${nag}`);
    tokens.push([number, `${move.san}${suffix}`, ...others].filter(Boolean).join(' '));
    numberNext = false;
    if (move.comment) {
      tokens.push(`{${move.comment}}`);
      numberNext = true;
    }
    for (const variation of move.variations) {
      tokens.push('(');
      writeMoves(variation, tokens);
      tokens.push(')');
      numberNext = true;
    }
  }
}

function fenAt(line, ply) {
  const chess = new Chess(line.startFen);
  for (const move of line.moves.slice(0, ply)) chess.move(move.san);
  return chess.fen();
}

// The FEN of every position on the line, from the start position (index 0) to after the last move.
export function lineFens(line) {
  const chess = new Chess(line.startFen);
  const fens = [chess.fen()];
  for (const move of line.moves) {
    chess.move(move.san);
    fens.push(chess.fen());
  }
  return fens;
}

// Comments written by the removed move analysis ("[analyse] ..." and "[bedste] ...") are kept in the PGN but not shown.
export function isShownComment(text) {
  return Boolean(text) && !text.startsWith('[analyse] ') && !text.startsWith('[bedste] ');
}

// Returns the list that holds line as one of its alternatives (a move's variations or an end variation), or null.
function findAlternatives(node, line) {
  const lists = [...node.moves.map((move) => move.variations), node.endVariations ?? []];
  for (const list of lists) {
    if (list.includes(line)) return list;
    for (const variation of list) {
      const found = findAlternatives(variation, line);
      if (found) return found;
    }
  }
  return null;
}

// Compares the board part, side to move, castling and en passant, but not the move counters.
function samePosition(fenA, fenB) {
  return fenA.split(' ').slice(0, 4).join(' ') === fenB.split(' ').slice(0, 4).join(' ');
}

// Records a move played from position ply of line and returns the line and ply to show.
// The same move as the next one just moves on. A move that continues the line is appended,
// unless the game is finished: then a move after the last move becomes an end variation.
// Any other move becomes a variation of the next move, or reuses one that already exists.
// At the start of a variation, the alternative is a sibling of that variation: it is found under root,
// or it is added to freeVariants when the variation is a free variation typed from the board.
export function recordMove(line, ply, san, { finished = false, root = line, freeVariants = [] } = {}) {
  const next = line.moves[ply];
  if (next?.san === san) return { line, ply: ply + 1 };

  const fen = fenAt(line, ply);
  const [move] = parseMoveText(san, fen).moves;
  if (!next && !finished) {
    line.moves.push(move);
    return { line, ply: ply + 1 };
  }

  let alternatives = next ? next.variations : (line.endVariations ??= []);
  if (next && ply === 0) alternatives = findAlternatives(root, line) ?? (freeVariants.includes(line) ? freeVariants : alternatives);
  const existing = alternatives.find((variation) => variation.moves[0]?.san === san && samePosition(variation.startFen, fen));
  if (existing) return { line: existing, ply: 1 };

  const variation = { startFen: fen, moves: [move] };
  alternatives.push(variation);
  return { line: variation, ply: 1 };
}

// Removes the moves after ply of line, with their variations and the alternatives after the last move.
// Returns the set of lines that were removed, so the caller can forget them.
export function removeMovesAfter(line, ply) {
  const removed = line.moves.splice(ply);
  const detached = [...removed.flatMap((move) => move.variations), ...(line.endVariations ?? [])];
  delete line.endVariations;
  return collectLines(detached);
}

// The plies where the variations of line branch off, with the list that holds them at each ply.
function branchPoints(line) {
  return [
    ...line.moves.map((move, ply) => ({ ply, list: move.variations })),
    { ply: line.moves.length, list: line.endVariations ?? [] },
  ];
}

// Finds where target branches off below line: the line and ply it starts from, and the list that holds it.
export function findBranch(line, target) {
  for (const { ply, list } of branchPoints(line)) {
    if (list.includes(target)) return { line, ply, list };
    for (const variation of list) {
      const found = findBranch(variation, target);
      if (found) return found;
    }
  }
  return null;
}

// The lines the board plays to reach target from root, each with how many of its moves are played.
// A variation starts after its parent's moves up to the branch ply, so the board plays them as one row. Null if target is not under root.
export function routeTo(root, target) {
  if (root === target) return [{ line: root, count: target.moves.length }];
  for (const { ply, list } of branchPoints(root)) {
    for (const variation of list) {
      const rest = routeTo(variation, target);
      if (rest) return [{ line: root, count: ply }, ...rest];
    }
  }
  return null;
}

// The board ply of ply in line, when the board plays route.
export function boardPly(route, line, ply) {
  let offset = 0;
  for (const segment of route) {
    if (segment.line === line) return offset + ply;
    offset += segment.count;
  }
  return null;
}

// The line and ply shown for a board ply. A branch point belongs to the line it branches from.
export function linePosition(route, position) {
  let offset = 0;
  for (const [index, { line, count }] of route.entries()) {
    const end = offset + count;
    if (index === route.length - 1 || position <= end) return { line, ply: position - offset };
    offset = end;
  }
  return null;
}

function collectLines(lines, found = new Set()) {
  for (const line of lines) {
    found.add(line);
    line.moves.forEach((move) => collectLines(move.variations, found));
    collectLines(line.endVariations ?? [], found);
  }
  return found;
}
