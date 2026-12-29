import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeUzbekTextForTts } from '../../../server/uzbekTtsNormalizer.ts';

describe('uzbekTtsNormalizer', () => {
  it('converts percentages into natural Uzbek spoken words', () => {
    assert.equal(normalizeUzbekTextForTts('Javob 100% aniq!'), 'Javob yuz foiz aniq!');
    assert.equal(normalizeUzbekTextForTts('50% chegirma va 17% qism'), 'ellik foiz chegirma va 17 foiz qism');
  });

  it('normalizes mixed apostrophes for Uzbek o‘, g‘, and tutuq belgisi', () => {
    assert.equal(
      normalizeUzbekTextForTts("O`quvchi to'g'ri ma'no topdi va gʻalaba qozondi."),
      'O‘quvchi to‘g‘ri ma’no topdi va g‘alaba qozondi.',
    );
    assert.equal(
      normalizeUzbekTextForTts("Qo'shish va bo'lish amali"),
      'Qo‘shish va bo‘lish amali',
    );
  });

  it('expands math symbols and measurement units for 3-4 grade kids', () => {
    assert.equal(
      normalizeUzbekTextForTts('3 × 4 = 12 sm²'),
      '3 ko‘paytirish 4 teng 12 kvadrat santimetr',
    );
    assert.equal(
      normalizeUzbekTextForTts('10 - 3 = 7 kg'),
      '10 ayirish 3 teng 7 kilogramm',
    );
    assert.equal(
      normalizeUzbekTextForTts('100% -> 50%'),
      'yuz foiz, demak, ellik foiz',
    );
  });

  it('strips markdown formatting and emojis cleanly', () => {
    assert.equal(
      normalizeUzbekTextForTts('**1)** Avval `12 + 8` ni toping 😊\n- Keyin 2 ga bo‘ling.'),
      'birinchi: Avval 12 qo‘shish 8 ni toping. Keyin 2 ga bo‘ling.',
    );
  });

  it('truncates long text at a sentence boundary when possible', () => {
    const longText = 'Birinchi gap bu yerda. Ikkinchi gap ham juda yaxshi tushuntirilgan. Uchinchi gap esa juda uzun bo‘lib ketadi.';
    const out = normalizeUzbekTextForTts(longText, 70);
    assert.equal(out, 'Birinchi gap bu yerda. Ikkinchi gap ham juda yaxshi tushuntirilgan.');
  });
});
