/** Every sport game, by id. */
import { archery } from './archery';
import { basketball } from './basketball';
import { bowling } from './bowling';
import type { SportDef } from './core';
import { darts } from './darts';
import { golf } from './golf';
import { kabaddi } from './kabaddi';
import { penalty } from './penalty';
import { tabletennis } from './tabletennis';

export const SPORTS: Record<string, SportDef> = Object.fromEntries([penalty, basketball, archery, darts, bowling, tabletennis, golf, kabaddi].map((s) => [s.id, s]));
