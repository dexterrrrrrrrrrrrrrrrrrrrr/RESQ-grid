import { describe, it, expect } from 'vitest';
import { explainReport } from '../apps/api/src/report-explanation';
const text = 'Hemoglobin 10.5 g/dL Reference 12.0 - 16.0';
const finding = {
  test: 'Hemoglobin',
  value: '10.5',
  unit: 'g/dL',
  reference: '12.0 - 16.0',
  quote: text,
};
const explain = (f = finding, source = text) =>
  explainReport({ findings: [f] }, source, 'fixture');
describe('evidence-bound report explanations', () => {
  it('compares the report range and supplies a sourced explanation without diagnosis', () => {
    const f = explain().findings[0];
    expect(f.comparison).toBe('BELOW');
    expect(f.explanation).toContain('carries oxygen');
    expect(f.explanation).not.toContain('anemia');
    expect(f.sourceUrl).toContain('medlineplus.gov');
  });
  it('does not substitute generic healthy ranges', () => {
    const source = 'Hemoglobin 10.5 g/dL';
    const f = explain({ ...finding, reference: null, quote: source }, source)
      .findings[0];
    expect(f.comparison).toBe('NOT_COMPARED');
  });
  it('rejects invented values, units, ranges and evidence', () => {
    for (const patch of [
      { value: '8.0' },
      { unit: 'mg/dL' },
      { reference: '13 - 18' },
      { quote: 'Hemoglobin 8.0 g/dL Reference 12.0 - 16.0' },
    ])
      expect(() => explain({ ...finding, ...patch })).toThrow();
  });
  it('does not interpret a reference number as the reported result', () => {
    expect(() => explain({ ...finding, value: '12.0' })).toThrow();
  });
  it('uses inclusive boundaries and refuses one-sided, population-labelled and unit-bearing ranges', () => {
    for (const [value, comparison] of [
      ['12.0', 'WITHIN'],
      ['16.0', 'WITHIN'],
      ['17.0', 'ABOVE'],
    ]) {
      const quote = `Hemoglobin ${value} g/dL Reference 12.0 - 16.0`;
      expect(
        explain({ ...finding, value, quote }, quote).findings[0].comparison,
      ).toBe(comparison);
    }
    for (const reference of [
      '<16.0',
      'Women 12.0 - 16.0',
      '12.0 - 16.0 mg/dL',
    ]) {
      const quote = `Hemoglobin 10.5 g/dL Reference ${reference}`;
      expect(
        explain({ ...finding, reference, quote }, quote).findings[0].comparison,
      ).toBe('NOT_COMPARED');
    }
  });
  it('does not compare an OCR-damaged or unknown unit', () => {
    const quote = 'Platelets 250 x10"9/L Reference 150 - 400';
    const result = explainReport(
      {
        findings: [
          {
            test: 'Platelets',
            value: '250',
            unit: 'x10"9/L',
            reference: '150 - 400',
            quote,
          },
        ],
      },
      quote,
      'fixture',
    );
    expect(result.findings[0].comparison).toBe('NOT_COMPARED');
  });
  it('rejects injected free-form conclusions and duplicate results', () => {
    expect(() =>
      explainReport(
        { findings: [{ ...finding, diagnosis: 'take medicine' }] },
        text,
        'fixture',
      ),
    ).toThrow();
    expect(() =>
      explainReport({ findings: [finding, finding] }, text, 'fixture'),
    ).toThrow();
  });
});
