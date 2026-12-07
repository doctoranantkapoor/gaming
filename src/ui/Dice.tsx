import { useEffect, useRef, useState } from 'react';
import { diceStats, type BoardGame } from '../game/boardgame';
import { LUDO_COLORS } from '../game/ludo';
import { sfx } from '../game/sfx';

/** True for a moment after each roll, while the dice tumbles. */
export function useDiceRoll(rollN: number): boolean {
  const [rolling, setRolling] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setRolling(true);
    sfx.dice();
    const t = setTimeout(() => setRolling(false), 420);
    return () => clearTimeout(t);
  }, [rollN]);
  return rolling;
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export function Dice({ value, rolling }: { value: number; rolling: boolean }) {
  const [face, setFace] = useState(value || 6);
  useEffect(() => {
    if (!rolling) {
      setFace(value || 6);
      return;
    }
    const t = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    return () => clearInterval(t);
  }, [rolling, value]);
  return (
    <span className={`dice ${rolling ? 'rolling' : ''} ${!value ? 'blank' : ''}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} className={PIPS[face].includes(i) ? 'pip' : ''} />
      ))}
    </span>
  );
}


/** Everyone's dice, so you can see nobody got special rolls. */
export function FairDice({ game }: { game: BoardGame }) {
  const [open, setOpen] = useState(false);
  if (!game.rolled) return null;
  return (
    <div className="fair-dice">
      <button className="link small" onClick={() => setOpen(!open)}>
        🎲 Fair dice — see everyone’s rolls {open ? '▴' : '▾'}
      </button>
      {open && (
        <table>
          <thead>
            <tr>
              <th />
              {[1, 2, 3, 4, 5, 6].map((f) => (
                <th key={f}>{f}</th>
              ))}
              <th>avg</th>
            </tr>
          </thead>
          <tbody>
            {game.seats.map((s, i) => {
              const st = diceStats(game, i);
              return (
                <tr key={i}>
                  <td>
                    <span className="ludo-dot" style={{ background: LUDO_COLORS[s.color].hex }} /> {s.name}
                  </td>
                  {(game.rolled?.[i] ?? []).map((n, f) => (
                    <td key={f}>{n}</td>
                  ))}
                  <td>{st.rolls ? st.avg.toFixed(1) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {open && <p className="muted small">Every number has the same 1-in-6 chance for every player, people and computer alike. Over many rolls the average is about 3.5.</p>}
    </div>
  );
}
