import { z } from 'zod';
import { NARYAD_STATUSES } from './statuses.js';
import { isCalendarDate } from './calendar.js';
import { normalizePhone } from './phone.js';

const optionalText = (max: number) => z.string().trim().max(max).nullish()
  .transform((value) => value || null);
const organizationPhone = z.string().trim().max(20).nullish()
  .refine((value) => !value || normalizePhone(value) !== null, 'Укажите корректный телефон')
  .transform((value) => normalizePhone(value));
const organizationAddress = z.string().trim().min(1, 'Укажите адрес').max(500, 'Адрес должен содержать не более 500 символов');

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название организации').max(255, 'Название должно содержать не более 255 символов'),
  inn: z.string().trim().nullish().refine((value) => !value || /^\d{10}(\d{2})?$/.test(value), 'ИНН должен содержать 10 или 12 цифр')
    .transform((value) => value || null),
  contact_name: optionalText(128),
  phone: organizationPhone,
  phone_extra: organizationPhone,
  addresses: z.array(organizationAddress).max(100, 'Не более 100 адресов').default([])
    .refine((values) => new Set(values.map((value) => value.toLocaleLowerCase('ru'))).size === values.length, 'Адреса не должны повторяться'),
});

export const createOrganizationAddressSchema = z.object({
  address: organizationAddress,
});

export const saveKktSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название ККТ').max(100, 'Название должно содержать не более 100 символов'),
});

export type SaveOrganization = z.infer<typeof createOrganizationSchema>;
export type OrganizationInput = z.input<typeof createOrganizationSchema>;
export type SaveKkt = z.infer<typeof saveKktSchema>;

export const naryadStatusSchema = z.enum(NARYAD_STATUSES);
export const prioritySchema = z.enum(['normal', 'urgent']);
export const sourceSchema = z.enum(['manual', 'import', 'access', 'copy']);
export const actorTypeSchema = z.enum(['user', 'executor', 'system']);
export const executorStatusSchema = z.enum(['invited', 'pending', 'active', 'disabled']);
export const userRoleSchema = z.enum(['admin', 'manager']);

export const workItemSchema = z.object({
  work_type_id: z.number().int().positive(),
  qty: z.number().int().min(1).max(65535).default(1),
});

const calendarDateSchema = z.string().refine(isCalendarDate, 'Укажите корректную дату в формате ГГГГ-ММ-ДД');
const queryBoolean = z.union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')]);

export const createNaryadSchema = z.object({
  title: z.string().trim().max(500).nullish().transform((value) => value ?? ''),
  org_name: z.string().max(255).nullish(),
  address: z.string().max(500).nullish(),
  contacts_raw: z.string().nullish(),
  contact_name: z.string().max(128).nullish(),
  phone: z.string().max(20).nullish(),
  phone_extra: z.string().max(200).nullish(),
  priority: prioritySchema.default('normal'),
  description: z.string().nullish(),
  is_onsite: z.boolean().default(false),
  in_settlement: z.boolean().default(true),
  executor_id: z.number().int().positive().nullish(),
  planned_date: calendarDateSchema.nullish(),
  planned_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Укажите корректное время').nullish(),
  deadline_at: z.string().nullish(),
  kkt_model: z.string().max(100).nullish(),
  kkt_serial: z.string().max(50).nullish(),
  client_id: z.number().int().positive().nullish(),
  kkt_id: z.number().int().positive().nullish(),
  template_id: z.number().int().positive().nullish(),
  work_items: z.array(workItemSchema).default([]),
});

export const updateNaryadSchema = createNaryadSchema.partial().extend({
  version: z.number().int().positive(),
});

export const changeStatusSchema = z.object({
  status: naryadStatusSchema,
  version: z.number().int().positive(),
  comment: z.string().nullish(),
  resolution: z.string().trim().nullish(),
  cancel_reason: z.string().trim().max(255).nullish(),
  hold_reason: z.string().trim().max(255).nullish(),
});

const sortBySchema = z.enum(['id', 'planned_date', 'status', 'org_name', 'created_at']).default('planned_date');
const sortDirSchema = z.enum(['asc', 'desc']).default('asc');

export const listNaryadsSchema = z.object({
  scope: z.enum(['active', 'archive', 'current', 'mine']).default('active'),
  status: naryadStatusSchema.optional(),
  executor_id: z.coerce.number().int().positive().optional(),
  is_onsite: queryBoolean.optional(),
  date_from: calendarDateSchema.optional(),
  date_to: calendarDateSchema.optional(),
  overdue: queryBoolean.optional(),
  search: z.string().trim().max(500).optional(),
  sort_by: sortBySchema,
  sort_dir: sortDirSchema,
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(200).default(50),
});

export const grabNaryadSchema = z.object({
  executor_id: z.number().int().positive(),
});

export const setExecutorStatusSchema = z.object({
  status: z.enum(['active', 'disabled']),
});

export const createExecutorSchema = z.object({
  full_name: z.string().min(1, 'Имя обязательно').max(128),
  phone: z.string().max(20).nullish(),
  zone: z.string().max(64).nullish(),
});

export const updateExecutorSchema = createExecutorSchema.partial();

export const createWorkTypeSchema = z.object({
  name: z.string().min(1, 'Название обязательно').max(100),
  coefficient: z.number().min(0).default(1),
  sort: z.number().int().default(0),
  active: z.boolean().default(true),
});

export const updateWorkTypeSchema = createWorkTypeSchema.partial();

export const createTemplateSchema = z.object({
  name: z.string().min(1, 'Название обязательно').max(100),
  payload: z.record(z.unknown()),
});

export const updateTemplateSchema = createTemplateSchema.partial();

export const loginSchema = z.object({
  login: z.string().min(1, 'Логин обязателен'),
  password: z.string().min(1, 'Пароль обязателен'),
});

export const executorAccountSchema = z.object({
  login: z.string().trim().min(1, 'Введите логин').max(64, 'Логин должен содержать не более 64 символов'),
  password: z.string().min(8, 'Пароль должен содержать не менее 8 символов')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Пароль должен занимать не более 72 байт'),
});

export type CreateNaryad = z.infer<typeof createNaryadSchema>;
export type UpdateNaryad = z.infer<typeof updateNaryadSchema>;
export type ChangeStatus = z.infer<typeof changeStatusSchema>;
export type ListNaryadsFilter = z.infer<typeof listNaryadsSchema>;
export type CreateExecutor = z.infer<typeof createExecutorSchema>;
export type UpdateExecutor = z.infer<typeof updateExecutorSchema>;
export type CreateWorkType = z.infer<typeof createWorkTypeSchema>;
export type UpdateWorkType = z.infer<typeof updateWorkTypeSchema>;
export type CreateTemplate = z.infer<typeof createTemplateSchema>;
export type UpdateTemplate = z.infer<typeof updateTemplateSchema>;
export type WorkItemInput = z.infer<typeof workItemSchema>;
