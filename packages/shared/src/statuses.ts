export const NARYAD_STATUSES = [
  'new',
  'assigned',
  'accepted',
  'in_progress',
  'on_hold',
  'done',
  'cancelled',
] as const;

export type NaryadStatus = (typeof NARYAD_STATUSES)[number];

export const ACTIVE_NARYAD_STATUSES = ['new', 'assigned', 'accepted', 'in_progress', 'on_hold'] as const;
export const ARCHIVED_NARYAD_STATUSES = ['done', 'cancelled'] as const;

export const STATUS_TRANSITIONS: Record<NaryadStatus, NaryadStatus[]> = {
  new: ['assigned', 'accepted', 'cancelled'],
  assigned: ['accepted', 'new', 'cancelled'],
  accepted: ['in_progress', 'on_hold', 'cancelled'],
  in_progress: ['done', 'on_hold', 'cancelled'],
  on_hold: ['accepted', 'in_progress', 'cancelled'],
  done: ['in_progress'],
  cancelled: [],
};

export function canTransition(from: NaryadStatus, to: NaryadStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

export function needsExecutor(status: NaryadStatus): boolean {
  return status !== 'new' && status !== 'cancelled';
}
