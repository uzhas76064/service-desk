import { z } from 'zod';

export const requestTypes = [
  'Техническое обслуживание',
  'Внеплановый ремонт',
  'Замена ФН',
  'Настройка ОФД',
  'Ввод в эксплуатацию',
] as const;
export const statusLabels = {
  draft: 'Черновик',
  pending: 'Ожидает регистрации',
  registered: 'Зарегистрирована',
  working: 'В обработке',
  question: 'Требуется уточнение',
  done: 'Выполнена',
  cancelled: 'Отменена',
} as const;
export type PortalStatus = keyof typeof statusLabels;
export const draftSchema = z
  .object({
    type: z.enum(requestTypes).nullable(),
    equipment: z.string().max(64).nullable(),
    priority: z.enum(['normal', 'urgent']),
    problem: z.string().trim().max(4000),
  })
  .strict();
export type Draft = z.infer<typeof draftSchema>;
export const submissionSchema = draftSchema.extend({
  type: z.enum(requestTypes),
  problem: z.string().trim().min(10, 'Опишите проблему минимум в 10 символах').max(4000),
});
export const profileSchema = z
  .object({
    organization: z.string().trim().min(1).max(255),
    inn: z.string().regex(/^(?:\d{10}|\d{12})$/),
    address: z.string().max(500),
    contact: z.string().trim().min(1).max(128),
    phone: z.string().min(1).max(20),
    equipment: z
      .array(
        z.object({
          id: z.string().min(1).max(64),
          model: z.string().min(1).max(100),
          serial: z.string().min(1).max(50),
          fn: z.string().max(64).optional(),
          ofd: z.string().max(128).optional(),
        }),
      )
      .max(500)
      .refine(
        (items) => new Set(items.map((item) => item.id)).size === items.length,
        'Повторяющийся идентификатор кассы',
      ),
  })
  .strict();
export type Profile = z.infer<typeof profileSchema>;
export type EntryKind = 'status' | 'question' | 'staff' | 'customer' | 'file';
export interface PortalEntry {
  id: number;
  kind: EntryKind;
  text: string;
  created: string;
  unread: boolean;
}
export interface PortalFile {
  id: number;
  name: string;
  size: number;
}
export interface PortalSummary {
  equipment: string | null;
  engineer: string | null;
  id: string;
  number: string | null;
  status: PortalStatus;
  type: string | null;
  problem: string;
  priority: Draft['priority'];
  created: string;
  updated: string;
  deadline: string | null;
  unread: boolean;
}
export interface PortalDetail extends PortalSummary {
  draft: Draft;
  profile: Profile;
  version: number;
  entries: PortalEntry[];
  files: PortalFile[];
  engineer: string | null;
  completed: string | null;
  result: string | null;
  deliveryHelp: boolean;
}
export const emptyDraft: Draft = { type: null, equipment: null, priority: 'normal', problem: '' };
