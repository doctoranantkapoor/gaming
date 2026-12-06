import { describe, expect, it } from 'vitest';
import { QUICK_CHAT, cleanChat } from './chatFilter';

describe('safe chat', () => {
  it('leaves normal chat alone', () => {
    for (const t of [
      'gg well played!',
      'night everyone, see you tomorrow',
      'that was a classic assassin move',
      'Gandhi Jayanti holiday 🎉',
      'I scored 881 in the puzzle',
      'jhatpat aao, game start',
      'as fast as you can',
      'Room code ABCD',
      'snap! I fell in the lava',
      'I need to install the update',
      'instant win lol',
      ...QUICK_CHAT,
    ])
      expect(cleanChat(t)).toBe(t);
  });

  it('hides swear words, even when disguised', () => {
    for (const t of ['fuck you', 'FUUUCK', 'sh1t', 'you b!tch', 'what the f u c k', 's.h.i.t', 'teri ma ki chut... madarchod', 'chutiya hai', 'bhosdike', 'nigga', 'kys']) {
      const c = cleanChat(t);
      expect(c, t).toContain('###');
      expect(c.toLowerCase(), t).not.toMatch(/fu+ck|shit|sh1t|b!tch|madarchod|chutiya|bhosdike|nigga|\bkys\b/);
    }
    expect(cleanChat('you ass')).toBe('you ###');
  });

  it('hides ways to contact someone outside the game', () => {
    const cases = [
      'call me 98765 43210',
      'my no is +91-98765-43210',
      'mail me at kid.gamer@gmail.com',
      'go to www.example.com now',
      'https://bit.ly/xyz',
      'free robux at freegems.xyz',
      'add me on insta @cool_kid_99',
      'whatsapp me',
      'join my discord',
      'snapchat?',
    ];
    for (const t of cases) {
      const c = cleanChat(t);
      expect(c, t).toContain('###');
      expect(c, t).not.toMatch(/\d{5}|@gmail|example\.com|bit\.ly|freegems|cool_kid|whatsapp|discord|snapchat/i);
    }
  });

  it('keeps messages short', () => {
    expect(cleanChat('a'.repeat(500)).length).toBe(200);
  });
});
