import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { backend, loadGame, nav, toast } from '../app';
import { uid } from '../backend/local';
import type { Profile } from '../backend/types';
import { WorldBuilder, blankWorld } from '../game/builtins';
import { validateGame } from '../game/engine';
import { reachabilityWarnings } from '../game/solver';
import { getSettings } from '../game/fx';
import {
  ANSWER_COLORS, CATEGORIES, COLOR_BLOCKS, categoryOf, defaultRules, MAX_STORY_BEATS, MODE_INFO, MOOD_INFO, PAD_LETTERS, THEMES, WEATHER_INFO, WORLD_D, WORLD_H, WORLD_W,
  cellCoords, type GameDef, type GameMode, type Mood, type ThemeId, type Weather,
} from '../game/types';
import { WorldView } from '../three/world';
import { SoloRun } from './GamePage';
import { CATEGORY_PROMPTS, EXAMPLE_PROMPTS, generateGame } from '../game/generator';
import { PERK_INFO, type PassPerk } from '../game/shop';

const PALETTE: { c: string; name: string; color: string }[] = [
  { c: '#', name: 'Block', color: '#8d99ae' },
  ...Object.entries(COLOR_BLOCKS).map(([c, color]) => ({ c, name: 'Colour', color })),
  { c: '^', name: 'Kill block', color: '#ff2a3d' },
  { c: 'J', name: 'Jump pad', color: '#39ff88' },
  { c: 'o', name: 'Coin', color: '#ffcc33' },
  { c: 'F', name: 'Finish flag', color: '#ffffff' },
  { c: 'S', name: 'Start point', color: '#7cf7ff' },
  { c: 'K', name: 'Checkpoint', color: '#4dd0ff' },
  { c: 'H', name: 'Hill zone', color: '#ffd24a' },
  ...PAD_LETTERS.map((L) => ({ c: L, name: `Answer ${L}`, color: ANSWER_COLORS[L] })),
];

function template(mode: GameMode): string {
  const b = new WorldBuilder();
  b.cells.splice(0, b.cells.length, ...blankWorld().split(''));
  if (mode !== 'race') b.fill(13, 1, 26, 18, 2, 29, '.');
  if (mode === 'coins') for (const [x, z] of [[5, 10], [10, 20], [20, 12], [26, 24], [16, 16], [8, 28], [28, 6]]) b.set(x, 1, z, 'o');
  if (mode === 'quiz') {
    b.fill(2, 0, 20, 7, 0, 27, 'A').fill(10, 0, 20, 15, 0, 27, 'B').fill(17, 0, 20, 22, 0, 27, 'C').fill(24, 0, 20, 29, 0, 27, 'D');
  }
  if (mode === 'battle' || mode === 'tag' || mode === 'survival') for (const [x, z] of [[8, 8], [23, 8], [8, 23], [23, 23]]) b.fill(x, 1, z, x + 1, 2, z + 1, '5');
  if (mode === 'hill') b.fill(13, 1, 13, 18, 1, 18, '5').fill(14, 2, 14, 17, 2, 17, 'H');
  return b.toString();
}

function newGame(me: Profile, mode: GameMode, withStory: boolean): GameDef {
  const now = Date.now();
  return {
    id: `g-${uid(10)}`,
    title: '',
    description: '',
    ownerId: me.id,
    ownerName: me.name,
    mode,
    w: WORLD_W,
    h: WORLD_H,
    d: WORLD_D,
    blocks: template(mode),
    timeLimit: 90,
    speed: 1,
    jump: 1,
    gravity: 1,
    theme: 'day',
    weather: 'clear',
    dayNight: false,
    mood: withStory ? 'adventure' : mode === 'battle' ? 'epic' : 'adventure',
    rules: defaultRules(mode),
    story: withStory ? [{ speaker: 'Narrator', text: 'Once upon a time…' }] : [],
    questions: mode === 'quiz' ? [{ q: '2 + 2 = ?', answers: ['3', '4', '5', '22'], correct: 1 }] : [],
    questionTime: 10,
    published: false,
    plays: 0,
    likes: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export default function Studio({ id, me }: { id: string; me: Profile }) {
  const [def, setDef] = useState<GameDef | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (id === 'new') return setDef(null);
    void loadGame(id).then((g) => {
      if (!g || g.ownerId !== me.id) setMissing(true);
      else setDef(g);
    });
  }, [id, me.id]);
  const [fresh, setFresh] = useState(false);
  if (missing) return <div className="page center"><p>You can only edit your own games.</p></div>;
  if (!def)
    return id === 'new' ? (
      <TypePicker
        me={me}
        onPick={(g, generated) => {
          setFresh(generated);
          setDef(g);
        }}
      />
    ) : (
      <div className="page center">
        <div className="spinner" />
      </div>
    );
  return <Editor initial={def} fresh={fresh} />;
}

/** Speech-to-text with the browser's built-in recogniser (Chrome, Edge, Safari). */
function useVoice(onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);
  const supported = typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const toggle = () => {
    if (!supported) return toast('Voice typing isn’t available in this browser — try Chrome or Edge.');
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e: any) => onText(Array.from(e.results as ArrayLike<any>).map((r: any) => r[0].transcript).join(' '));
    rec.onerror = (e: any) => toast(e.error === 'not-allowed' ? 'Allow the microphone to speak your idea.' : 'Couldn’t hear you — try again.');
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };
  return { listening, toggle, supported };
}

function TypePicker({ me, onPick }: { me: Profile; onPick: (g: GameDef, generated: boolean) => void }) {
  const [story, setStory] = useState(false);
  const [idea, setIdea] = useState('');
  const preferred = useMemo<GameMode | 'auto'>(() => (me.interests[0] ? (CATEGORIES.find((c) => c.id === me.interests[0])?.mode ?? 'auto') : 'auto'), [me.interests]);
  const [type, setType] = useState<GameMode | 'auto'>(preferred);
  const voice = useVoice(setIdea);
  const [mine, setMine] = useState<GameDef[]>([]);
  useEffect(() => {
    void backend.listMyGames().then(setMine);
  }, []);
  const make = (text: string) => {
    if (!text.trim()) return;
    const g = generateGame(text, me, Date.now(), type === 'auto' ? undefined : type);
    // The chosen type always wins when one is picked.
    onPick(type === 'auto' || g.mode === type ? g : { ...g, mode: type, rules: defaultRules(type) }, true);
  };
  return (
    <div className="page studio-start">
      <h1>🛠️ Studio</h1>
      <section className="describe">
        <h2>✨ Describe your game — we’ll build it</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            make(idea);
          }}
        >
          <div className="describe-input">
            <textarea
              value={idea}
              maxLength={200}
              onChange={(e) => setIdea(e.target.value)}
              placeholder={voice.listening ? 'Listening… say your game idea' : 'Type or say your idea, e.g. a ninja fight on a volcano with lava rising'}
              aria-label="Describe your game"
            />
            <button type="button" className={`mic ${voice.listening ? 'on' : ''}`} onClick={voice.toggle} aria-label={voice.listening ? 'Stop listening' : 'Speak your idea'} title="Speak your idea">
              {voice.listening ? '■' : '🎤'}
            </button>
          </div>
          <button className="btn primary big" disabled={!idea.trim()}>
            ✨ Make my game
          </button>
        </form>
        <div className="type-row" role="radiogroup" aria-label="Game type">
          <span className="muted small">Type:</span>
          <button type="button" className={`chip pick ${type === 'auto' ? 'on' : ''}`} onClick={() => setType('auto')}>
            ✨ From my words
          </button>
          {(Object.keys(MODE_INFO) as GameMode[]).map((m) => (
            <button type="button" key={m} className={`chip pick ${type === m ? 'on' : ''}`} onClick={() => setType(m)}>
              {MODE_INFO[m].icon} {MODE_INFO[m].name}
            </button>
          ))}
        </div>
        <div className="chips">
          {(type !== 'auto' ? CATEGORY_PROMPTS[categoryOf(type)] : EXAMPLE_PROMPTS).map((p) => (
            <button key={p} className="chip idea" onClick={() => setIdea(p)}>
              {p}
            </button>
          ))}
        </div>
        <p className="muted small">Mention the type (obby, fighting, quiz, tag, coins, king of the hill, survival), a place (maze, tower, city, forest, islands), weather, how scary or funny, lives, lava or punching.</p>
      </section>
      <h2>…or start from a game type</h2>
      <div className="interest-grid">
        {(Object.keys(MODE_INFO) as GameMode[]).map((m) => (
          <button key={m} className="interest" onClick={() => onPick(newGame(me, m, story), false)}>
            <span className="cat-icon">{MODE_INFO[m].icon}</span>
            <b>{MODE_INFO[m].name}</b>
            <span className="muted small">{MODE_INFO[m].blurb}</span>
          </button>
        ))}
      </div>
      <label className="toggle big">
        <input type="checkbox" checked={story} onChange={(e) => setStory(e.target.checked)} />
        📖 Start my game with a story (you can make it suspenseful!)
      </label>
      {mine.length > 0 && (
        <>
          <h2>Your games</h2>
          <ul className="server-list">
            {mine.map((g) => (
              <li key={g.id}>
                <span>
                  {MODE_INFO[g.mode].icon} <b>{g.title || 'Untitled'}</b> {g.published ? '· published' : '· draft'}
                </span>
                <button className="btn small" onClick={() => nav(`/studio/${g.id}`)}>
                  Edit
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

type Tab = 'build' | 'game' | 'story' | 'quiz' | 'world' | 'passes';

function Editor({ initial, fresh = false }: { initial: GameDef; fresh?: boolean }) {
  const [def, setDef] = useState<GameDef>(initial);
  const [ready, setReady] = useState(fresh);
  const [tool, setTool] = useState<'build' | 'erase'>('build');
  const [brush, setBrush] = useState('#');
  const [tab, setTab] = useState<Tab>('build');
  const [testing, setTesting] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const undo = useRef<string[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<WorldView | null>(null);
  const defRef = useRef(def);
  defRef.current = def;
  const toolRef = useRef({ tool, brush });
  toolRef.current = { tool, brush };
  const me = backend.currentUser()!;
  const problems = useMemo(() => validateGame(def), [def]);

  const setBlocks = (blocks: string) => {
    undo.current.push(defRef.current.blocks);
    if (undo.current.length > 100) undo.current.shift();
    setDef((d) => ({ ...d, blocks }));
  };

  // 3D viewport
  useEffect(() => {
    if (testing) return;
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const world = new WorldView(canvas, getSettings().quality);
    worldRef.current = world;
    world.setGame({ ...defRef.current, weather: 'clear' });
    const controls = new OrbitControls(world.camera, canvas);
    controls.target.set(WORLD_W / 2, 1, WORLD_D / 2);
    world.camera.position.set(WORLD_W / 2 + 14, 22, WORLD_D + 10);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const ghost = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    ghost.visible = false;
    world.scene.add(ghost);
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const target = (clientX: number, clientY: number, erase: boolean): number | null => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, world.camera);
      const d = defRef.current;
      const hits = ray.intersectObjects(world.getPickables(), true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o && !o.userData.cells) o = o.parent;
        if (!o) continue;
        const cells: number[] = o.userData.cells;
        const cell = h.instanceId !== undefined && o instanceof THREE.InstancedMesh ? cells[h.instanceId] : cells[0];
        if (cell === undefined) continue;
        const tag = o.userData.tag;
        if (erase || tag === 'item' || tag === 'coin') return cell;
        const n = h.face?.normal ?? new THREE.Vector3(0, 1, 0);
        const [x, y, z] = cellCoords(d, cell);
        const nx = x + Math.round(n.x), ny = y + Math.round(n.y), nz = z + Math.round(n.z);
        if (nx < 0 || ny < 0 || nz < 0 || nx >= d.w || ny >= d.h || nz >= d.d) return null;
        return (ny * d.d + nz) * d.w + nx;
      }
      if (erase) return null;
      const p = new THREE.Vector3();
      if (ray.ray.intersectPlane(ground, p) && p.x >= 0 && p.z >= 0 && p.x < d.w && p.z < d.d) return (0 * d.d + Math.floor(p.z)) * d.w + Math.floor(p.x);
      return null;
    };

    let down: { x: number; y: number; t: number; button: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button };
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 400;
      const button = down.button;
      down = null;
      if (moved > 6 || !quick || button === 1) return;
      const erase = button === 2 || toolRef.current.tool === 'erase';
      const cell = target(e.clientX, e.clientY, erase);
      if (cell === null) return;
      const blocks = defRef.current.blocks.split('');
      blocks[cell] = erase ? '.' : toolRef.current.brush;
      setBlocks(blocks.join(''));
    };
    const onHover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const erase = toolRef.current.tool === 'erase';
      const cell = target(e.clientX, e.clientY, erase);
      if (cell === null) {
        ghost.visible = false;
        return;
      }
      const [x, y, z] = cellCoords(defRef.current, cell);
      ghost.position.set(x + 0.5, y + 0.5, z + 0.5);
      (ghost.material as THREE.MeshBasicMaterial).color.set(erase ? '#ff3b5c' : PALETTE.find((p) => p.c === toolRef.current.brush)?.color ?? '#fff');
      ghost.visible = true;
    };
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onHover);
    canvas.addEventListener('contextmenu', noMenu);
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      world.resize(r.width, r.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      controls.update();
      world.update(dt, controls.target);
      world.render();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onHover);
      canvas.removeEventListener('contextmenu', noMenu);
      world.dispose();
      worldRef.current = null;
    };
  }, [testing]);

  // Keep the 3D view in sync with edits.
  useEffect(() => {
    const w = worldRef.current;
    if (!w) return;
    if (w.game && w.game.theme === def.theme && w.game.mood === def.mood) {
      w.game = { ...def, weather: 'clear' };
      w.rebuild();
    } else w.setGame({ ...def, weather: 'clear' });
  }, [def]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        const prev = undo.current.pop();
        if (prev) setDef((d) => ({ ...d, blocks: prev }));
        e.preventDefault();
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  const save = async (publish?: boolean) => {
    if (publish && problems.length) return toast(problems[0]);
    const w = reachabilityWarnings(def);
    setWarnings(w);
    const saved = await backend.saveGame({ ...def, title: def.title.trim() || 'Untitled game', published: publish ?? def.published });
    setDef(saved);
    toast(publish ? '🎉 Published! Everyone can play it now.' : 'Saved');
    if (location.hash.endsWith('/new')) history.replaceState(null, '', `#/studio/${saved.id}`);
  };

  if (ready)
    return (
      <div className="page center">
        <div className="ob-card ready-card">
          <span className="ready-icon">{MODE_INFO[def.mode].icon}</span>
          <h1>“{def.title}” is ready!</h1>
          <p className="muted">
            {MODE_INFO[def.mode].name} · {MOOD_INFO[def.mood].name}
            {def.weather !== 'clear' ? ` · ${WEATHER_INFO[def.weather].name}` : ''}
          </p>
          <div className="btn-col">
            <button
              className="btn primary big"
              onClick={() => {
                setReady(false);
                setTesting(true);
              }}
            >
              ▶ Play it now
            </button>
            <button
              className="btn big"
              onClick={async () => {
                setReady(false);
                await save(true);
              }}
            >
              🌍 Publish for everyone
            </button>
            <button
              className="btn big"
              onClick={async () => {
                setReady(false);
                await save(false);
                toast('🔒 Saved privately — only you can see it.');
              }}
            >
              🔒 Keep it private
            </button>
            <button className="btn ghost" onClick={() => setReady(false)}>
              ✏️ Edit it first
            </button>
          </div>
        </div>
      </div>
    );

  if (testing) return <SoloRun game={{ ...def, title: def.title || 'Test' }} me={me} onExit={() => setTesting(false)} exitLabel="Back to Studio" bots={0} rewards={false} />;

  const set = (p: Partial<GameDef>) => setDef((d) => ({ ...d, ...p }));
  const tabs: [Tab, string][] = [
    ['build', '🧱 Build'],
    ['game', '🎮 Game'],
    ['story', '📖 Story'],
    ...(def.mode === 'quiz' ? ([['quiz', '📚 Questions']] as [Tab, string][]) : []),
    ['world', '🌦️ World & 4D'],
    ['passes', '💎 Passes'],
  ];

  return (
    <div className="studio">
      <div className="studio-bar">
        <button className="btn ghost" onClick={() => nav('/studio/new')}>
          ←
        </button>
        <input className="title-input" value={def.title} placeholder="Name your game" maxLength={40} onChange={(e) => set({ title: e.target.value })} aria-label="Game name" />
        <button className="btn" onClick={() => setTesting(true)} disabled={problems.some((p) => !p.startsWith('Give'))}>
          ▶ Test
        </button>
        <button className="btn" onClick={() => save()}>
          💾 Save
        </button>
        <button className="btn primary" onClick={() => save(true)}>
          🚀 Publish
        </button>
      </div>
      <div className="studio-body">
        <div className="studio-view" ref={wrapRef}>
          <canvas ref={canvasRef} />
          <div className="studio-tools">
            <button className={`btn small ${tool === 'build' ? 'primary' : ''}`} onClick={() => setTool('build')}>
              🧱 Place
            </button>
            <button className={`btn small ${tool === 'erase' ? 'primary' : ''}`} onClick={() => setTool('erase')}>
              🧽 Erase
            </button>
            <button className="btn small" onClick={() => undo.current.length && setDef((d) => ({ ...d, blocks: undo.current.pop()! }))}>
              ↶ Undo
            </button>
          </div>
          <div className="studio-help">Tap/click to place on a face · drag to orbit · right-click erases · pinch/scroll to zoom</div>
        </div>
        <div className="studio-side">
          <div className="tabs">
            {tabs.map(([t, label]) => (
              <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
                {label}
              </button>
            ))}
          </div>
          {(problems.length > 0 || warnings.length > 0) && (
            <div className="problems">
              {problems.map((p) => (
                <div key={p}>⚠️ {p}</div>
              ))}
              {warnings.map((p) => (
                <div key={p}>🧭 {p}</div>
              ))}
            </div>
          )}
          {tab === 'build' && (
            <div className="palette">
              {PALETTE.map((p, i) => (
                <button
                  key={`${p.c}-${i}`}
                  className={`pal ${brush === p.c && tool === 'build' ? 'on' : ''}`}
                  onClick={() => {
                    setBrush(p.c);
                    setTool('build');
                  }}
                  title={p.name}
                >
                  <span className="pal-swatch" style={{ background: p.c === '#' ? THEMES[def.theme].block : p.color }}>
                    {p.c === 'o' ? '🪙' : p.c === 'F' ? '🏁' : p.c === 'S' ? '⭐' : p.c === 'K' ? '🚩' : p.c === 'H' ? '👑' : p.c === 'J' ? '⤒' : p.c === '^' ? '☠' : PAD_LETTERS.includes(p.c as 'A') ? p.c : ''}
                  </span>
                  <span className="pal-name">{p.name}</span>
                </button>
              ))}
              <div className="btn-row">
                <button className="btn small" onClick={() => setBlocks(blankWorld())}>
                  Reset to baseplate
                </button>
                <button
                  className="btn small"
                  onClick={async () => {
                    setWarnings(reachabilityWarnings(def));
                    toast('Checked your world!');
                  }}
                >
                  🧭 Can players reach everything?
                </button>
              </div>
            </div>
          )}
          {tab === 'game' && (
            <div className="form">
              <label className="field">
                <span>Description</span>
                <textarea value={def.description} maxLength={160} onChange={(e) => set({ description: e.target.value })} placeholder="What's your game about?" />
              </label>
              <div className="field">
                <span>Game type</span>
                <div className="opt-row wrap">
                  {(Object.keys(MODE_INFO) as GameMode[]).map((m) => (
                    <button key={m} className={`btn small ${def.mode === m ? 'primary' : ''}`} onClick={() => set({ mode: m, rules: { ...defaultRules(m), lava: def.rules.lava || defaultRules(m).lava }, questions: m === 'quiz' && !def.questions.length ? [{ q: '', answers: ['', ''], correct: 0 }] : def.questions })}>
                      {MODE_INFO[m].icon} {MODE_INFO[m].name}
                    </button>
                  ))}
                </div>
                <p className="muted small">{MODE_INFO[def.mode].blurb}</p>
              </div>
              <div className="field">
                <span>Extra rules — mix them to make any kind of game</span>
                <label className="toggle">
                  <input type="checkbox" checked={def.mode === 'battle' || def.rules.pvp} disabled={def.mode === 'battle'} onChange={(e) => set({ rules: { ...def.rules, pvp: e.target.checked } })} />
                  👊 Players can punch each other
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={def.rules.lava} onChange={(e) => set({ rules: { ...def.rules, lava: e.target.checked } })} />
                  🌋 Lava rises during the round
                </label>
                <div className="seg">
                  <span>❤ Lives</span>
                  {[0, 1, 2, 3, 5].map((n) => (
                    <button key={n} className={`btn small ${def.rules.lives === n ? 'primary' : ''}`} onClick={() => set({ rules: { ...def.rules, lives: n } })}>
                      {n === 0 ? '∞' : n}
                    </button>
                  ))}
                </div>
                {def.mode === 'coins' && (
                  <Slider label="First to this many coins wins (0 = most coins)" value={def.rules.coinTarget} min={0} max={30} step={1} unit="" onChange={(v) => set({ rules: { ...def.rules, coinTarget: v } })} />
                )}
              </div>
              {def.mode !== 'quiz' && (
                <Slider label="Round length" value={def.timeLimit} min={30} max={300} step={10} unit="s" onChange={(v) => set({ timeLimit: v })} />
              )}
              <Slider label="Run speed" value={def.speed} min={0.6} max={1.6} step={0.1} unit="×" onChange={(v) => set({ speed: v })} />
              <Slider label="Jump height" value={def.jump} min={0.6} max={1.8} step={0.1} unit="×" onChange={(v) => set({ jump: v })} />
              <Slider label="Gravity" value={def.gravity} min={0.5} max={1.5} step={0.1} unit="×" onChange={(v) => set({ gravity: v })} />
            </div>
          )}
          {tab === 'story' && (
            <div className="form">
              <div className="field">
                <span>Mood</span>
                <div className="opt-row wrap">
                  {(Object.keys(MOOD_INFO) as Mood[]).map((m) => (
                    <button key={m} className={`btn small ${def.mood === m ? 'primary' : ''}`} onClick={() => set({ mood: m })} title={MOOD_INFO[m].blurb}>
                      {MOOD_INFO[m].icon} {MOOD_INFO[m].name}
                    </button>
                  ))}
                </div>
                <p className="muted small">{MOOD_INFO[def.mood].blurb}</p>
              </div>
              <p className="muted small">Your story plays like a movie scene before the round starts (up to {MAX_STORY_BEATS} lines).</p>
              {def.story.map((b, i) => (
                <div className="beat" key={i}>
                  <input value={b.speaker} maxLength={20} placeholder="Who is talking?" onChange={(e) => set({ story: def.story.map((x, j) => (j === i ? { ...x, speaker: e.target.value } : x)) })} />
                  <textarea value={b.text} maxLength={140} placeholder="What do they say?" onChange={(e) => set({ story: def.story.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  <button className="btn small ghost" onClick={() => set({ story: def.story.filter((_x, j) => j !== i) })}>
                    ✕
                  </button>
                </div>
              ))}
              {def.story.length < MAX_STORY_BEATS && (
                <button className="btn small" onClick={() => set({ story: [...def.story, { speaker: def.story.at(-1)?.speaker ?? 'Narrator', text: '' }] })}>
                  + Add story line
                </button>
              )}
            </div>
          )}
          {tab === 'quiz' && (
            <div className="form">
              <Slider label="Seconds per question" value={def.questionTime} min={5} max={30} step={1} unit="s" onChange={(v) => set({ questionTime: v })} />
              {def.questions.map((q, i) => (
                <div className="question" key={i}>
                  <div className="q-head">
                    <b>Q{i + 1}</b>
                    <input value={q.q} maxLength={120} placeholder="Question" onChange={(e) => set({ questions: def.questions.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                    <button className="btn small ghost" onClick={() => set({ questions: def.questions.filter((_x, j) => j !== i) })}>
                      ✕
                    </button>
                  </div>
                  {q.answers.map((a, k) => (
                    <div className="answer" key={k}>
                      <button
                        className={`ans-letter ${q.correct === k ? 'correct' : ''}`}
                        style={{ background: ANSWER_COLORS[PAD_LETTERS[k]] }}
                        onClick={() => set({ questions: def.questions.map((x, j) => (j === i ? { ...x, correct: k } : x)) })}
                        title="Mark as the right answer"
                      >
                        {PAD_LETTERS[k]}
                        {q.correct === k ? ' ✓' : ''}
                      </button>
                      <input
                        value={a}
                        maxLength={40}
                        placeholder={`Answer ${PAD_LETTERS[k]}`}
                        onChange={(e) => set({ questions: def.questions.map((x, j) => (j === i ? { ...x, answers: x.answers.map((y, m) => (m === k ? e.target.value : y)) } : x)) })}
                      />
                      {q.answers.length > 2 && (
                        <button
                          className="btn small ghost"
                          onClick={() =>
                            set({ questions: def.questions.map((x, j) => (j === i ? { ...x, answers: x.answers.filter((_y, m) => m !== k), correct: Math.min(x.correct, x.answers.length - 2) } : x)) })
                          }
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                  {q.answers.length < 4 && (
                    <button className="btn small" onClick={() => set({ questions: def.questions.map((x, j) => (j === i ? { ...x, answers: [...x.answers, ''] } : x)) })}>
                      + Answer
                    </button>
                  )}
                </div>
              ))}
              <button className="btn" onClick={() => set({ questions: [...def.questions, { q: '', answers: ['', '', '', ''], correct: 0 }] })}>
                + Add question
              </button>
              <p className="muted small">Place answer pads A–D in the world on the 🧱 Build tab.</p>
            </div>
          )}
          {tab === 'passes' && (
            <div className="form">
              <p className="muted small">
                Sell perks in your game for Gems. You earn 70% of every sale once your game is published. Perks only work in this game.
              </p>
              {(def.passes ?? []).map((p, i) => (
                <div className="question" key={p.id}>
                  <div className="q-head">
                    <input value={p.name} maxLength={30} placeholder="Pass name" onChange={(e) => set({ passes: def.passes!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                    <button className="btn small ghost" onClick={() => set({ passes: def.passes!.filter((_x, j) => j !== i) })}>
                      ✕
                    </button>
                  </div>
                  <div className="opt-row wrap">
                    {(Object.keys(PERK_INFO) as PassPerk[]).map((k) => (
                      <button key={k} className={`btn small ${p.perk === k ? 'primary' : ''}`} onClick={() => set({ passes: def.passes!.map((x, j) => (j === i ? { ...x, perk: k } : x)) })} title={PERK_INFO[k].blurb}>
                        {PERK_INFO[k].icon} {PERK_INFO[k].name}
                      </button>
                    ))}
                  </div>
                  <Slider label="Price" value={p.price} min={5} max={500} step={5} unit=" 💎" onChange={(v) => set({ passes: def.passes!.map((x, j) => (j === i ? { ...x, price: v } : x)) })} />
                </div>
              ))}
              {(def.passes?.length ?? 0) < 3 && (
                <button
                  className="btn"
                  onClick={() => set({ passes: [...(def.passes ?? []), { id: `pass-${uid(6)}`, name: 'Speed Pass', perk: 'speed', price: 25 }] })}
                >
                  + Add a game pass
                </button>
              )}
            </div>
          )}
          {tab === 'world' && (
            <div className="form">
              <div className="field">
                <span>Theme</span>
                <div className="opt-row wrap">
                  {(Object.keys(THEMES) as ThemeId[]).map((t) => (
                    <button key={t} className={`theme-btn ${def.theme === t ? 'on' : ''}`} style={{ background: `linear-gradient(${THEMES[t].sky}, ${THEMES[t].skyLow})` }} onClick={() => set({ theme: t })}>
                      {THEMES[t].name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span>Weather (4D: players see, hear and feel it)</span>
                <div className="opt-row wrap">
                  {(Object.keys(WEATHER_INFO) as Weather[]).map((w) => (
                    <button key={w} className={`btn small ${def.weather === w ? 'primary' : ''}`} onClick={() => set({ weather: w })} title={WEATHER_INFO[w].blurb}>
                      {WEATHER_INFO[w].icon} {WEATHER_INFO[w].name}
                    </button>
                  ))}
                </div>
                <p className="muted small">{WEATHER_INFO[def.weather].blurb} (Weather shows when you test or play.)</p>
              </div>
              <label className="toggle">
                <input type="checkbox" checked={def.dayNight} onChange={(e) => set({ dayNight: e.target.checked })} />
                🌗 Day & night cycle
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="field slider">
      <span>
        {label} <b>{unit === '×' ? value.toFixed(1) : value}{unit}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
