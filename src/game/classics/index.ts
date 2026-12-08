/** Every classic game, by id. */
import type { SportDef } from '../sports/core';
import { checkers } from './checkers';
import { chess } from './chess';
import { connect4 } from './connect4';
import { dots } from './dots';
import { mancala } from './mancala';
import { memory } from './memory';
import { pool } from './pool';
import { reversi } from './reversi';
import { seabattle } from './seabattle';
import { solitaire } from './solitaire';
import { sudoku } from './sudoku';
import { tictactoe } from './tictactoe';

export const CLASSICS: Record<string, SportDef> = Object.fromEntries([chess, checkers, pool, connect4, reversi, tictactoe, seabattle, dots, memory, sudoku, solitaire, mancala].map((s) => [s.id, s]));
