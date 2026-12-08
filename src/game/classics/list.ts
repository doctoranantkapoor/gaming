/** The classic games in the Classics hub (just names and looks; the games load when opened). */
import type { SportMeta } from '../sports/list';

export const CLASSIC_LIST: SportMeta[] = [
  { id: 'chess', name: 'Chess', icon: '♟️', colors: ['#a16207', '#1c1917'], tagline: 'The king of board games', friend: true },
  { id: 'checkers', name: 'Checkers', icon: '🔘', colors: ['#dc2626', '#1f2937'], tagline: 'Jump, capture, crown a King', friend: true },
  { id: 'connect4', name: 'Four in a Row', icon: '🔴', colors: ['#facc15', '#1d4ed8'], tagline: 'Drop discs, line up four', friend: true },
  { id: 'reversi', name: 'Reversi', icon: '⚫', colors: ['#16a34a', '#052e16'], tagline: 'Trap and flip — most discs wins', friend: true },
  { id: 'tictactoe', name: 'Tic-Tac-Toe', icon: '❌', colors: ['#ec4899', '#312e81'], tagline: 'Three in a row, best of 5', friend: true },
  { id: 'seabattle', name: 'Sea Battle', icon: '🚢', colors: ['#0284c7', '#0c1e3a'], tagline: 'Find and sink the hidden fleet', friend: false },
  { id: 'dots', name: 'Dots & Boxes', icon: '🔲', colors: ['#0ea5e9', '#4c1d95'], tagline: 'Close a box, go again', friend: true },
  { id: 'memory', name: 'Memory Match', icon: '🃏', colors: ['#f59e0b', '#be185d'], tagline: 'Flip two, find the pairs', friend: true },
  { id: 'pool', name: '8-Ball Pool', icon: '🎱', colors: ['#0f766e', '#422006'], tagline: 'Pot your group, then the black', friend: true },
  { id: 'sudoku', name: 'Sudoku', icon: '🔢', colors: ['#6366f1', '#0f172a'], tagline: 'Fill the grid, 1 to 9', friend: false },
  { id: 'solitaire', name: 'Solitaire', icon: '🂡', colors: ['#15803d', '#14532d'], tagline: 'The classic patience card game', friend: false },
  { id: 'mancala', name: 'Mancala', icon: '🫘', colors: ['#b45309', '#422006'], tagline: 'Sow seeds, fill your store', friend: true },
];

export const classicMeta = (id: string) => CLASSIC_LIST.find((s) => s.id === id);
