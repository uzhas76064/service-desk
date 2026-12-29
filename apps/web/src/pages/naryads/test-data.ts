import type { NaryadDetail } from '@service-desk/shared';

export function naryadFixture(overrides: Partial<NaryadDetail> = {}): NaryadDetail {
  return {
    id: 99, legacy_id: null, client_id: null, kkt_id: null, title: 'Синтетический наряд',
    org_name: null, address: null, contacts_raw: null, contact_name: null,
    phone: null, phone_extra: null, priority: 'normal', description: null,
    is_onsite: false, in_settlement: true, status: 'new', executor_id: null,
    planned_date: null, planned_time: null, deadline_at: null, kkt_model: null,
    kkt_serial: null, resolution: null, parts: null, price: null,
    cancel_reason: null, hold_reason: null, source: 'manual', import_batch_id: null,
    template_id: null, version: 1, created_by: 1,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    done_at: null, work_items: [], events: [], photos: [], ...overrides,
  };
}
