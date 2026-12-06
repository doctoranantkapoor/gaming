import { describe, expect, it } from 'vitest';
import { HI } from './hi';
import { load, t, tr } from './index';

describe('Hindi', () => {
  load(HI);

  it('translates whole text, ignoring extra spaces', () => {
    expect(tr('Play')).toBe('खेलें');
    expect(tr('  Create account \n')).toBe('अकाउंट बनाएँ');
    expect(tr('Something nobody wrote')).toBeNull();
    expect(t('Something nobody wrote')).toBe('Something nobody wrote');
  });

  it('fills in names and numbers, translating them too when it can', () => {
    expect(tr('Ravi sent you a friend request')).toBe('Ravi ने आपको फ्रेंड रिक्वेस्ट भेजी');
    expect(tr('🚩 Report Ravi')).toBe('🚩 Ravi की रिपोर्ट करें');
    expect(tr('Yorker · 142 km/h')).toBe('यॉर्कर · 142 km/h');
    expect(tr('Cat ears — 120 Gems')).toBe('बिल्ली के कान — 120 जेम्स');
    expect(tr('5 coins')).toBe('5 सिक्के');
  });

  it('leaves numbers, codes and Hindi alone', () => {
    expect(tr('42')).toBeNull();
    expect(tr('खेलें')).toBeNull();
  });

  it('every Hindi line only uses blanks the English has', () => {
    for (const [en, hi] of Object.entries(HI)) {
      const need = new Set(en.match(/\{\d\}/g) ?? []);
      for (const b of hi.match(/\{\d\}/g) ?? []) expect(need.has(b), `${en} → ${hi}`).toBe(true);
      expect(hi.trim().length, en).toBeGreaterThan(0);
    }
  });
});

describe('Hindi lists', () => {
  load(HI);
  it('translates each part of a list joined with +', () => {
    expect(tr('Golden crown + Halo + Dragon wings + Knight')).toBe('सुनहरा ताज + प्रभामंडल + ड्रैगन के पंख + योद्धा');
  });
});
