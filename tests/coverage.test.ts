import { describe, it, expect } from 'vitest';
import { recommendPost } from '../apps/api/src/coverage.js';
import {
  CoverageInputSchema,
  HandoverCodeSchema,
} from '../packages/shared/src/index.js';
describe('Coverage decisions using explicit road-time fixtures', () => {
  it('improves observed coverage while retaining other crews', () => {
    const result = recommendPost(
      [
        [200, 900, 900],
        [900, 900, 200],
      ],
      [[200, 200, 900]],
      [[300], [500]],
      600,
    );
    expect(result.baseline).toBe(2);
    expect(result.best).toEqual({ crew: 0, post: 0, covered: 3, travel: 300 });
  });
  it('does not recommend a move that exposes another demand location', () => {
    expect(
      recommendPost([[100, 900]], [[900, 100]], [[50]], 600).best,
    ).toBeNull();
  });
  it('rejects unreachable posts and excessive relocation times', () => {
    expect(
      recommendPost([[900]], [[100], [100]], [[null, 1801]], 600).best,
    ).toBeNull();
    expect(recommendPost([[null]], [[null]], [[10]], 600).baseline).toBe(0);
  });
  it('prefers the shorter relocation for the same improvement', () => {
    expect(
      recommendPost([[900]], [[100], [100]], [[200, 100]], 600).best?.post,
    ).toBe(1);
  });
  it('validates response windows and handover token formats', () => {
    expect(CoverageInputSchema.safeParse({ responseMinutes: 1 }).success).toBe(
      false,
    );
    expect(
      HandoverCodeSchema.safeParse({ code: 'https://untrusted.example/scan' })
        .success,
    ).toBe(false);
    expect(
      HandoverCodeSchema.parse({ code: `RESQ-HANDOVER:${'a'.repeat(32)}` })
        .code,
    ).toContain('RESQ-HANDOVER');
  });
});
