import { describe, expect, it } from 'vitest';
import {
  careDraftReducer as reduce,
  newCareDraft,
  dirtyCare,
} from '../apps/web/src/lib/care-draft';
const initial = { handover: 'Initial record', doctorId: null, updatedAt: 'v1' };
const latest = {
  handover: 'Hospital update',
  doctorId: 'doctor-1',
  updatedAt: 'v2',
};
describe('handover synchronization', () => {
  it('ignores a delayed older response after a newer save is confirmed', () => {
    const saved = newCareDraft(latest);
    expect(reduce(saved, { type: 'receive', value: initial })).toBe(saved);
    expect(
      reduce(saved, {
        type: 'receive',
        value: { handover: '', doctorId: null, updatedAt: null },
      }),
    ).toBe(saved);
  });
  it('refreshes untouched forms automatically', () => {
    expect(
      reduce(newCareDraft(initial), { type: 'receive', value: latest }),
    ).toEqual(newCareDraft(latest));
  });
  it('preserves unfinished clinical text and its original save version when a remote edit arrives', () => {
    const draft = reduce(newCareDraft(initial), {
      type: 'edit',
      handover: 'Unsent crew notes',
    });
    const conflict = reduce(draft, { type: 'receive', value: latest });
    expect(conflict.handover).toBe('Unsent crew notes');
    expect(conflict.base).toEqual(initial);
    expect(conflict.latest).toEqual(latest);
    expect(dirtyCare(conflict)).toBe(true);
    expect(reduce(conflict, { type: 'loadLatest' })).toEqual(
      newCareDraft(latest),
    );
  });
  it('protects unsaved doctor changes and recognizes a successful save receipt', () => {
    const draft = reduce(newCareDraft(initial), {
      type: 'edit',
      doctorId: 'doctor-2',
    });
    const conflict = reduce(draft, { type: 'receive', value: latest });
    expect(conflict.doctorId).toBe('doctor-2');
    const saved = reduce(draft, {
      type: 'receive',
      value: { ...initial, doctorId: 'doctor-2', updatedAt: 'v3' },
    });
    expect(dirtyCare(saved)).toBe(false);
    expect(saved.base.updatedAt).toBe('v3');
  });
});
