export interface CareValue {
  handover: string;
  doctorId: string | null;
  updatedAt: string | null;
}
export interface CareDraft {
  base: CareValue;
  latest: CareValue;
  handover: string;
  doctorId: string | null;
}
export const careValue = (
  care: { handover: string; doctorId: string | null; updatedAt: string } | null,
): CareValue => ({
  handover: care?.handover ?? '',
  doctorId: care?.doctorId ?? null,
  updatedAt: care?.updatedAt ?? null,
});
export const newCareDraft = (value: CareValue): CareDraft => ({
  base: value,
  latest: value,
  handover: value.handover,
  doctorId: value.doctorId,
});
export const dirtyCare = (state: CareDraft) =>
  state.handover !== state.base.handover ||
  state.doctorId !== state.base.doctorId;
export function careDraftReducer(
  state: CareDraft,
  action:
    | { type: 'receive'; value: CareValue }
    | { type: 'edit'; handover?: string; doctorId?: string | null }
    | { type: 'loadLatest' },
): CareDraft {
  if (action.type === 'edit')
    return {
      ...state,
      ...('handover' in action ? { handover: action.handover! } : {}),
      ...('doctorId' in action ? { doctorId: action.doctorId! } : {}),
    };
  if (action.type === 'loadLatest') return newCareDraft(state.latest);
  if (action.value.updatedAt === state.latest.updatedAt) return state;
  // A slower request must not roll a confirmed save back to an older version.
  if (
    state.latest.updatedAt &&
    (!action.value.updatedAt || action.value.updatedAt < state.latest.updatedAt)
  )
    return state;
  if (
    !dirtyCare(state) ||
    (action.value.handover === state.handover &&
      action.value.doctorId === state.doctorId)
  )
    return newCareDraft(action.value);
  return { ...state, latest: action.value };
}
