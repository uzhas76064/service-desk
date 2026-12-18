import type {
  Naryad, NaryadWithItems, NaryadDetail, NaryadEvent, NaryadWorkItem, NaryadPhoto,
  Executor, WorkType, NaryadTemplate, User, PaginatedResult, ImportBatch, ImportRowError,
  CreateNaryad, UpdateNaryad, ListNaryadsFilter,
  CreateExecutor, UpdateExecutor,
  CreateWorkType, UpdateWorkType,
  CreateTemplate, UpdateTemplate, WorkItemInput, NaryadStatus,
} from '@service-desk/shared';

export interface Actor {
  type: 'user' | 'executor' | 'system';
  id: number | null;
}

export type NaryadListFilter = Omit<ListNaryadsFilter, 'scope'> & {
  statuses?: readonly NaryadStatus[];
  period?: { from: string; to: string };
};

export interface INaryadRepo {
  list(filter: NaryadListFilter): Promise<PaginatedResult<NaryadWithItems>>;
  getById(id: number): Promise<NaryadDetail | null>;
  create(data: CreateNaryad, actor: Actor, portalKey?: string, importBatchId?: number): Promise<NaryadDetail>;
  update(id: number, data: UpdateNaryad, actor: Actor): Promise<NaryadDetail>;
  changeStatus(id: number, status: NaryadStatus, version: number, extra: {
    comment?: string | null;
    resolution?: string | null;
    cancel_reason?: string | null;
    hold_reason?: string | null;
  }, actor: Actor): Promise<NaryadDetail>;
  grabFromPool(id: number, executorId: number, actor?: Actor): Promise<NaryadDetail | null>;
  setWorkItems(naryadId: number, items: WorkItemInput[]): Promise<NaryadWorkItem[]>;
  addEvent(event: Omit<NaryadEvent, 'id' | 'created_at'>): Promise<NaryadEvent>;
  addPhoto(naryadId: number, filePath: string, executorId?: number | null, tgFileId?: string | null): Promise<NaryadPhoto>;
}

export interface IExecutorRepo {
  list(): Promise<Executor[]>;
  getById(id: number): Promise<Executor | null>;
  getByTelegramId(telegramId: number): Promise<Executor | null>;
  getByInviteToken(token: string): Promise<Executor | null>;
  create(data: CreateExecutor): Promise<Executor>;
  update(id: number, data: UpdateExecutor): Promise<Executor | null>;
  createInvite(executorId: number): Promise<{ token: string; expires: string } | null>;
  activate(id: number, telegramId: number, telegramName: string, token: string): Promise<Executor | null>;
  setStatus(id: number, status: Executor['status']): Promise<Executor | null>;
}

export interface IWorkTypeRepo {
  list(): Promise<WorkType[]>;
  getById(id: number): Promise<WorkType | null>;
  create(data: CreateWorkType): Promise<WorkType>;
  update(id: number, data: UpdateWorkType): Promise<WorkType | null>;
}

export interface ITemplateRepo {
  list(): Promise<NaryadTemplate[]>;
  getById(id: number): Promise<NaryadTemplate | null>;
  create(data: CreateTemplate, userId: number | null): Promise<NaryadTemplate>;
  update(id: number, data: UpdateTemplate): Promise<NaryadTemplate | null>;
  remove(id: number): Promise<boolean>;
}

export type NewExecutorAccount = Pick<User, 'login' | 'password_hash' | 'full_name'> & { executor_id: number };

export interface IUserRepo {
  getByLogin(login: string): Promise<User | null>;
  getById(id: number): Promise<User | null>;
  getNames(ids: number[]): Promise<Map<number, string>>;
  getExecutorAccountIds(): Promise<Set<number>>;
  createExecutorAccount(data: NewExecutorAccount): Promise<User | null>;
}

export interface IImportBatchRepo {
  create(data: { filename: string; mapping: Record<string, string> | null; created_by: number }): Promise<ImportBatch>;
  getById(id: number): Promise<ImportBatch | null>;
  list(): Promise<ImportBatch[]>;
  updateCounts(id: number, rowsTotal: number, rowsOk: number, rowsFailed: number, errors: ImportRowError[]): Promise<ImportBatch | null>;
}
