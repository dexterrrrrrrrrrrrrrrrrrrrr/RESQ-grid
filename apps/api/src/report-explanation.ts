import { z } from 'zod';
import { ReportAnalysisSchema } from '@resq/shared';
export const ExtractedReportSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            test: z.string().trim().min(2).max(100),
            value: z.string().trim().min(1).max(60),
            unit: z.string().trim().min(1).max(40).nullable(),
            reference: z.string().trim().min(1).max(100).nullable(),
            quote: z.string().trim().min(5).max(500),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();
const sourceUrl =
  'https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/';
const descriptions: [RegExp, string, string][] = [
  [
    /^(hemoglobin|haemoglobin|hgb|hb)$/i,
    'Hemoglobin is a protein in red blood cells that carries oxygen.',
    'https://medlineplus.gov/lab-tests/hemoglobin-test/',
  ],
  [
    /^(wbc|white blood cell(s| count)?|total leukocyte count)$/i,
    'This test counts white blood cells, which are part of the immune system.',
    'https://medlineplus.gov/lab-tests/white-blood-count-wbc/',
  ],
  [
    /^(platelets?|platelet count)$/i,
    'Platelets are blood cells that help blood clot.',
    'https://medlineplus.gov/lab-tests/platelet-tests/',
  ],
  [
    /^(glucose|blood glucose|fasting glucose|fasting blood glucose|blood sugar)$/i,
    'This measures glucose, a type of sugar, in your blood. Whether you were fasting matters when interpreting it.',
    'https://medlineplus.gov/lab-tests/blood-glucose-test/',
  ],
  [
    /^(hba1c|hemoglobin a1c|haemoglobin a1c|a1c)$/i,
    'HbA1c reflects your average blood glucose over roughly the past three months.',
    'https://medlineplus.gov/lab-tests/hemoglobin-a1c-hba1c-test/',
  ],
  [
    /^(creatinine|serum creatinine)$/i,
    'Creatinine is a waste product. This test is one part of checking how your kidneys are working.',
    'https://medlineplus.gov/lab-tests/creatinine-test/',
  ],
  [
    /^(alt|alanine aminotransferase|sgpt)$/i,
    'ALT is an enzyme measured as part of assessing liver health. The result does not identify a cause by itself.',
    'https://medlineplus.gov/lab-tests/alt-blood-test/',
  ],
  [
    /^(ast|aspartate aminotransferase|sgot)$/i,
    'AST is an enzyme found in the liver and other tissues. Its level needs to be interpreted with other tests.',
    'https://medlineplus.gov/lab-tests/ast-test/',
  ],
  [
    /^(tsh|thyroid stimulating hormone)$/i,
    'TSH is a hormone that signals the thyroid. It is used with other information to assess thyroid function.',
    'https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/',
  ],
  [
    /^(total cholesterol|cholesterol|hdl|hdl cholesterol|ldl|ldl cholesterol|triglycerides)$/i,
    'This is part of a blood-fat assessment. Different cholesterol and triglyceride results have different meanings and are considered together with your health history.',
    'https://medlineplus.gov/lab-tests/cholesterol-levels/',
  ],
];
const comparableUnits = new Set([
  'g/dl',
  'g/l',
  'mg/dl',
  'mg/l',
  'mmol/l',
  'umol/l',
  'µmol/l',
  'μmol/l',
  'u/l',
  'iu/l',
  'miu/l',
  'uiu/ml',
  'µiu/ml',
  'μiu/ml',
  'ng/ml',
  'pg/ml',
  'fl',
  'pg',
  '%',
  'x10^9/l',
  '10^9/l',
  'x10^3/µl',
  'x10^3/μl',
  '10^3/µl',
  '10^3/μl',
  'cells/µl',
  'cells/μl',
  '/µl',
  '/μl',
]);
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
export function explainReport(raw: unknown, text: string, model: string) {
  const extracted = ExtractedReportSchema.parse(raw);
  const source = normalize(text);
  const seen = new Set<string>();
  const findings = extracted.findings.map((f) => {
    const quote = normalize(f.quote);
    if (!source.includes(quote)) throw new Error('Unverified report evidence');
    for (const part of [f.test, f.value, f.unit, f.reference])
      if (part && !quote.includes(normalize(part)))
        throw new Error('Unverified report field');
    const testEnd = quote.indexOf(normalize(f.test)) + normalize(f.test).length;
    const tail = quote.slice(testEnd);
    const escaped = f.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const valueMatch = new RegExp(`(^|[^\\w.])${escaped}(?![\\w.])`).exec(tail);
    if (!valueMatch) throw new Error('Unverified value association');
    const valueStart = testEnd + valueMatch.index + valueMatch[1].length;
    const prefix = quote.slice(testEnd, valueStart).trim();
    if (prefix && !/^(?:result\s*)?[:|=]?$/i.test(prefix))
      throw new Error('Ambiguous result association');
    if (
      f.reference &&
      valueStart + f.value.length > quote.lastIndexOf(normalize(f.reference))
    )
      throw new Error('A reference number is not the patient result');
    const key = `${f.test.toLowerCase()}:${quote}`;
    if (seen.has(key)) throw new Error('Duplicate result');
    seen.add(key);
    let comparison: 'ABOVE' | 'BELOW' | 'WITHIN' | 'NOT_COMPARED' =
      'NOT_COMPARED';
    // Compare only an explicit two-sided numeric range printed after this result.
    // Reject inferred units, population ranges and ambiguous comparator formats.
    const bounds = f.reference?.match(
      /^(-?\d+(?:\.\d+)?)\s*[-–—]\s*(-?\d+(?:\.\d+)?)$/,
    );
    if (
      bounds &&
      /^-?\d+(?:\.\d+)?$/.test(f.value) &&
      f.unit &&
      comparableUnits.has(f.unit.toLowerCase().replace(/\s/g, '')) &&
      quote.lastIndexOf(f.reference!) > testEnd + valueMatch.index &&
      Number(bounds[1]) <= Number(bounds[2])
    ) {
      const value = Number(f.value),
        low = Number(bounds[1]),
        high = Number(bounds[2]);
      comparison = value < low ? 'BELOW' : value > high ? 'ABOVE' : 'WITHIN';
    }
    const known = descriptions.find(([pattern]) => pattern.test(f.test));
    const meaning =
      known?.[1] ??
      `This is a result labelled “${f.test}” in your report. A test-specific explanation is not available here.`;
    const assessment =
      comparison === 'NOT_COMPARED'
        ? 'No automatic comparison was made. The result, units or reference range need review.'
        : `The reported value is ${comparison.toLowerCase()} the reference interval printed beside it. This comparison alone cannot tell whether you have a condition or need treatment.`;
    return {
      ...f,
      comparison,
      explanation: `${meaning} ${assessment}`,
      question:
        comparison === 'ABOVE' || comparison === 'BELOW'
          ? `What could affect my ${f.test} result, and do I need a repeat test or follow-up?`
          : `How does my ${f.test} result fit with my symptoms, history and other tests?`,
      sourceUrl: known?.[2] ?? sourceUrl,
    };
  });
  return ReportAnalysisSchema.parse({
    findings,
    model,
    analyzedAt: new Date().toISOString(),
    limitations: [
      'AI extraction and photo recognition can miss or misread results. Check every value, unit and quoted range against the original report.',
      'Only the listed findings were explained. Other results, footnotes, age-specific ranges and narrative or imaging findings may not be covered.',
      'Within range does not guarantee good health; outside range does not establish a diagnosis. Your clinician must interpret results in context.',
    ],
  });
}
