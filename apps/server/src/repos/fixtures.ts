import type { Executor, WorkType, Naryad, NaryadWorkItem, NaryadEvent, NaryadTemplate, User } from '@service-desk/shared';

const now = '2026-11-03T09:00:00.000Z';
const d = (offset: number) => {
  const dt = new Date('2026-11-03');
  dt.setDate(dt.getDate() + offset);
  return dt.toISOString().slice(0, 10);
};

export const users: User[] = [
  { id: 1, login: 'admin', password_hash: '$2b$10$dgl4k6cittCgr0OYBpb5guc4xLFhTLjBP5GCOSF9qxR2YuFx1FJEW', full_name: 'Администратор', role: 'admin', active: true, created_at: now },
  { id: 2, login: 'manager', password_hash: '$2b$10$dgl4k6cittCgr0OYBpb5guc4xLFhTLjBP5GCOSF9qxR2YuFx1FJEW', full_name: 'Анна Смирнова', role: 'manager', active: true, created_at: now },
];

export const executors: Executor[] = [
  { id: 1, legacy_id: null, full_name: 'Сергей Иванов', phone: '+79161112233', zone: 'Центр', telegram_id: 100001, telegram_name: 'sivanov', status: 'active', invite_token: null, invite_expires: null, created_at: now },
  { id: 2, legacy_id: null, full_name: 'Ольга Петрова', phone: '+79164445566', zone: 'Север', telegram_id: 100002, telegram_name: 'opetrova', status: 'active', invite_token: null, invite_expires: null, created_at: now },
  { id: 3, legacy_id: null, full_name: 'Дмитрий Соколов', phone: '+79167778899', zone: 'Юг', telegram_id: 100003, telegram_name: 'dsokolov', status: 'active', invite_token: null, invite_expires: null, created_at: now },
  { id: 4, legacy_id: null, full_name: 'Алексей Козлов', phone: '+79161001020', zone: 'Восток', telegram_id: 100004, telegram_name: 'akozlov', status: 'active', invite_token: null, invite_expires: null, created_at: now },
  { id: 5, legacy_id: null, full_name: 'Мария Волкова', phone: '+79162002030', zone: 'Запад', telegram_id: 100005, telegram_name: 'mvolkova', status: 'active', invite_token: null, invite_expires: null, created_at: now },
  { id: 6, legacy_id: 23, full_name: 'Исполнитель №23', phone: null, zone: null, telegram_id: null, telegram_name: null, status: 'disabled', invite_token: null, invite_expires: null, created_at: now },
];

export const workTypes: WorkType[] = [
  { id: 1, legacy_id: null, name: 'Замена ФН', coefficient: 1.25, sort: 10, active: true },
  { id: 2, legacy_id: null, name: 'Замена ФН/Срок Окончания ФН', coefficient: 1.00, sort: 11, active: true },
  { id: 3, legacy_id: null, name: 'Замена ФН/Прошивка', coefficient: 2.00, sort: 12, active: true },
  { id: 4, legacy_id: null, name: 'Плановое ТО', coefficient: 0.33, sort: 20, active: true },
  { id: 5, legacy_id: null, name: 'Ремонт', coefficient: 1.00, sort: 30, active: true },
  { id: 6, legacy_id: null, name: 'Доработка ККМ', coefficient: 1.00, sort: 31, active: true },
  { id: 7, legacy_id: null, name: 'Диагностика', coefficient: 0.25, sort: 40, active: true },
  { id: 8, legacy_id: null, name: 'Регистрация', coefficient: 1.00, sort: 50, active: true },
  { id: 9, legacy_id: null, name: 'Перерегистрация', coefficient: 0.50, sort: 52, active: true },
  { id: 10, legacy_id: null, name: 'Прошивка', coefficient: 1.00, sort: 60, active: true },
  { id: 11, legacy_id: null, name: 'Настройка', coefficient: 0.50, sort: 61, active: true },
  { id: 12, legacy_id: null, name: 'Консультация', coefficient: 0.33, sort: 70, active: true },
];

const orgs = [
  'ГБУК ГМЗ Царицыно', 'ООО Ромашка', 'ИП Петров А.В.', 'АО ТехноСервис',
  'ООО Хлебушек', 'ИП Сидорова М.Н.', 'ООО Кофемания', 'ГБУЗ Поликлиника №5',
  'ООО Букет', 'ИП Козлов Д.А.',
];

const addresses = [
  'Москва, ул. Дольская, 1', 'Москва, Ленинский пр-т, 15', 'Москва, ул. Садовая, 8',
  'Москва, ул. Тверская, 22', 'Москва, ул. Арбат, 10', 'Подольск, ул. Ленина, 5',
  'Мытищи, ул. Мира, 3', 'Химки, пр-т Мельникова, 12', 'Балашиха, ш. Энтузиастов, 7',
  'Люберцы, ул. Кирова, 19',
];

const contacts = [
  'Ирина Ковалёва', 'Андрей Сергеев', 'Мария Ли', 'Пётр Николаев',
  'Светлана Орлова', 'Олег Дмитриев', 'Наталья Фёдорова', 'Виктор Егоров',
];

function makeNaryad(id: number): Naryad {
  const statuses: Array<Naryad['status']> = ['new', 'assigned', 'accepted', 'in_progress', 'on_hold', 'done', 'cancelled'];
  const statusIdx = id <= 8 ? 0 : id <= 14 ? 1 : id <= 20 ? 2 : id <= 28 ? 3 : id <= 30 ? 4 : id <= 42 ? 5 : 6;
  const status = statuses[statusIdx];
  const executorId = status === 'new' ? null : ((id % 5) + 1);
  const orgIdx = id % orgs.length;
  const wtIdx = (id % workTypes.length);

  return {
    id,
    legacy_id: null,
    client_id: null,
    kkt_id: null,
    title: `${orgs[orgIdx]}, ${workTypes[wtIdx].name}`,
    org_name: orgs[orgIdx],
    address: addresses[id % addresses.length],
    contacts_raw: `${contacts[id % contacts.length]} +7916${String(10000000 + id).slice(1)}`,
    contact_name: contacts[id % contacts.length],
    phone: `+7916${String(10000000 + id).slice(1)}`,
    phone_extra: null,
    priority: id % 7 === 0 ? 'urgent' : 'normal',
    description: null,
    is_onsite: id % 3 !== 0,
    in_settlement: true,
    status,
    executor_id: executorId,
    planned_date: d(id <= 42 ? id - 30 : id - 40),
    planned_time: id % 2 === 0 ? '10:00:00' : '14:00:00',
    deadline_at: null,
    kkt_model: id % 2 === 0 ? 'Атол FPrint-22ПТК' : 'Эвотор СТ2Ф',
    kkt_serial: `SN${String(100000 + id)}`,
    resolution: status === 'done' ? 'Работа выполнена.' : null,
    parts: null,
    price: status === 'done' ? (id % 3 === 0 ? 1500 : null) : null,
    cancel_reason: status === 'cancelled' ? 'Клиент отменил' : null,
    hold_reason: status === 'on_hold' ? 'Ждём запчасть' : null,
    source: 'manual',
    import_batch_id: null,
    template_id: null,
    version: 1,
    created_by: 2,
    created_at: now,
    updated_at: now,
    done_at: status === 'done' ? now : null,
  };
}

export const naryads: Naryad[] = Array.from({ length: 50 }, (_, i) => makeNaryad(i + 1));

export const naryadWorkItems: NaryadWorkItem[] = naryads.map((n, i) => ({
  id: i + 1,
  naryad_id: n.id,
  work_type_id: (n.id % workTypes.length) + 1,
  qty: 1,
  coefficient: workTypes[n.id % workTypes.length].coefficient,
}));

export const naryadEvents: NaryadEvent[] = naryads
  .filter((n) => n.status !== 'new')
  .map((n, i) => ({
    id: i + 1,
    naryad_id: n.id,
    actor_type: 'user' as const,
    actor_id: 2,
    event_type: 'status_change',
    from_status: 'new',
    to_status: n.status,
    changes: null,
    comment: null,
    created_at: now,
  }));

export const templates: NaryadTemplate[] = [
  { id: 1, name: 'Замена ФН (выезд)', payload: { is_onsite: true, work_items: [{ work_type_id: 1, qty: 1 }] }, created_by: 2, created_at: now },
  { id: 2, name: 'Плановое ТО', payload: { is_onsite: true, work_items: [{ work_type_id: 4, qty: 1 }] }, created_by: 2, created_at: now },
  { id: 3, name: 'Консультация (удалённо)', payload: { is_onsite: false, work_items: [{ work_type_id: 12, qty: 1 }] }, created_by: 2, created_at: now },
];
