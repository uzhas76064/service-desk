# Наряды ККТ — CLAUDE.md

## Проект
Онлайн-замена MS Access для управления нарядами на обслуживание ККТ.
Менеджер работает в веб-панели, исполнитель — через Telegram-бот.

## Стек
- **Бэкенд:** Node.js 22, TypeScript (strict), Fastify 5
- **БД:** MySQL 8, `mysql2/promise`, чистый SQL, репозитории с интерфейсами
- **Бот:** grammY, long polling в одном процессе с сервером
- **Фронтенд:** Vite, React 19, React Router, TanStack Query, react-hook-form + zod
- **Стили:** CSS с переменными, без UI-фреймворков
- **Тесты:** vitest
- **Валидация:** zod, схемы в `packages/shared`

## Структура
```
apps/server/
  src/index.ts              Fastify + bot startup
  src/app.ts                buildApp() — создание приложения, выбор repo mode
  src/auth.ts               JWT (signToken, verifyToken, requireAuth hook)
  src/db.ts                 MySQL connection pool (getPool/closePool)
  src/repos/interfaces.ts   Интерфейсы репозиториев (INaryadRepo, IExecutorRepo, etc.)
  src/repos/fixtures.ts     Синтетические фикстуры (50 нарядов, 2 пользователя)
  src/repos/memory/         In-memory реализации
  src/repos/mysql/          MySQL реализации (FOR UPDATE, транзакции)
  src/services/
    naryad.service.ts       Бизнес-логика нарядов
    import.service.ts       Парсинг Excel/CSV, маппинг колонок, импорт
  src/routes/
    naryads.ts              CRUD + статусы + grab
    executors.ts            CRUD + invite + activate
    work-types.ts           CRUD
    templates.ts            CRUD + DELETE
    auth.ts                 Login/logout/me (rate limiting)
    import.ts               Upload/parse/run/batches
  src/bot/
    index.ts                grammY бот (команды, inline-кнопки)
    notifications.ts        Напоминания за N дней до planned_date
apps/web/
  src/App.tsx               BrowserRouter, AuthProvider, AuthGate
  src/Layout.tsx            Topbar, навигация, logout
  src/auth.tsx              AuthProvider + useAuth hook
  src/api.ts                Fetch-обёртка для всех API
  src/pages/
    NaryadList.tsx           Список с фильтрами, группировкой по датам
    NaryadDetail.tsx         Карточка наряда, события, смена статуса
    NaryadForm.tsx           Создание/редактирование, шаблоны, work items
    ExecutorList.tsx         CRUD исполнителей, invite
    WorkTypeList.tsx         CRUD видов работ
    TemplateList.tsx         CRUD шаблонов
    ImportPage.tsx           Визард импорта (upload → mapping → result)
    Login.tsx                Страница входа
  src/components/
    StatusBadge.tsx          Бейджи статусов и приоритетов
    Modal.tsx                Модальное окно
    Toast.tsx                Уведомления (ToastProvider + useToast)
    Confirm.tsx              Диалог подтверждения
  src/hooks.ts              useFilterParams (синхронизация с URL)
  src/styles.css             CSS-дизайн из макета
packages/shared/
  src/schemas.ts            Zod-схемы (входные данные)
  src/types.ts              TypeScript-интерфейсы (сущности, ImportBatch)
  src/statuses.ts           Статусы и переходы
  src/phone.ts              Нормализация телефонов
db/schema.sql               Схема-источник истины
db/migrations/              001_init.sql, 002_seed_admin.sql
tools/migrate-access.mjs    Перенос из Access (SQL-дампы DBeaver)
ecosystem.config.cjs        PM2 конфиг для продакшена
docs/reference/             Макет servis-desk-maket.html
```

## Команды
```bash
npm install                    # установка зависимостей
docker compose up -d           # запуск MySQL
npm run migrate                # миграции
npm run dev:server             # сервер (tsx watch, port 3000)
npm run dev:web                # фронтенд (vite dev, port 5173, прокси на 3000)
npm test                       # 66 тестов (vitest)
npm run lint                   # ESLint
npm run format                 # Prettier
npm run build                  # сборка shared → web → server
npm start                      # продакшен-запуск (node --env-file=.env)
pm2 start ecosystem.config.cjs # продакшен через PM2
```

## Схема данных
Источник истины: `db/schema.sql`. Изменения — через новые миграции в `db/migrations/`.
Миграции: нумерованные `.sql` файлы, раннер в `apps/server/src/migrate.ts`, таблица `schema_migrations`.

## Статусы наряда
`new` → `assigned` → `accepted` → `in_progress` → `done`
Боковые: `on_hold` (из accepted/in_progress), `cancelled` (из любого не завершённого).
`done` → `in_progress` только менеджер. Таблица переходов в `packages/shared/src/statuses.ts`.

## Бизнес-правила
- Каждое изменение наряда = транзакция + запись в `naryad_events`.
- Оптимистичная блокировка по `naryads.version`.
- Взятие из пула: `UPDATE ... WHERE status='new' AND executor_id IS NULL`.
- Телефоны нормализуются к `+7XXXXXXXXXX`. Логика в `packages/shared/src/phone.ts`.
- Уведомление исполнителю — за N дней до `planned_date`, не при назначении.
- Поле `description` может содержать секреты — не слать целиком в бот/логи.
- Данные Access не коммитятся.

## API
Режим репо: `REPO=memory` — in-memory (без MySQL), иначе по `DB_HOST`.
Авторизация: JWT в httpOnly cookie `sd_token`. Все эндпоинты кроме login требуют `requireAuth`.
```
POST   /api/auth/login        body: { login, password }  (rate limit: 5/15min)
POST   /api/auth/logout
GET    /api/auth/me

GET    /api/naryads           ?status=&executor_id=&search=&page=&per_page=&is_onsite=&date_from=&date_to=&overdue=
GET    /api/naryads/:id
POST   /api/naryads           body: CreateNaryad
PUT    /api/naryads/:id       body: UpdateNaryad (version обязателен)
POST   /api/naryads/:id/status  body: ChangeStatus
POST   /api/naryads/:id/grab   body: { executor_id }

GET    /api/executors
POST   /api/executors
PUT    /api/executors/:id
POST   /api/executors/:id/invite
POST   /api/executors/:id/status

GET    /api/work-types
POST   /api/work-types
PUT    /api/work-types/:id

GET    /api/templates
POST   /api/templates
PUT    /api/templates/:id
DELETE /api/templates/:id

POST   /api/import/parse       multipart (file) → { headers, preview, suggestedMapping }
POST   /api/import/run         multipart (file + mapping JSON) → ImportBatch
GET    /api/import/batches
GET    /api/import/batches/:id
```

## Переменные окружения
См. `.env.example`. Секреты только из env, никогда в коде.

## Запрещённые зависимости
ORM, Redis, GraphQL, микросервисы, Docker для продакшена, husky/commitlint, semantic-release, UI-библиотеки.

## Терминология
«Наряд», не «заявка». Интерфейс и сообщения на русском. Идентификаторы в коде на английском.

## Цветовая палитра (из макета)
```css
--bg:#f4a26a; --mid:#fce9d8; --tx:#5f4a35; --st:#8a4a1c;
--ac:#e8741a; --er:#c0271b; --gd:#e0c3a6
```
Шрифт ≥13px (таблицы ≥12px), системный, без Google Fonts.

## Тесты (66)
- `packages/shared/src/phone.test.ts` — 7 тестов нормализации телефонов
- `packages/shared/src/statuses.test.ts` — 7 тестов переходов статусов
- `apps/server/src/routes/naryads.test.ts` — 18 тестов CRUD, фильтры, статусы, версии, grab
- `apps/server/src/routes/executors.test.ts` — 7 тестов CRUD, invite, disable
- `apps/server/src/routes/work-types.test.ts` — 4 теста CRUD
- `apps/server/src/routes/templates.test.ts` — 4 теста CRUD + DELETE
- `apps/server/src/routes/auth.test.ts` — 8 тестов login/logout/me, невалидные токены
- `apps/server/src/routes/import.test.ts` — 5 тестов парсинг CSV, импорт, ошибки
- `apps/server/src/bot/bot.test.ts` — 6 тестов invite flow, статусы, grab

Тесты используют Fastify `inject()` с in-memory репозиториями (buildApp из app.ts).

## Авторизация
- JWT: `signToken`/`verifyToken` в `auth.ts`, секрет из `JWT_SECRET` env
- Cookie: httpOnly `sd_token`, 8ч, secure в production
- Rate limiting: 5 попыток / 15 мин на IP (in-memory Map)
- Фикстуры: admin/admin123, manager/admin123 (bcrypt hash в fixtures.ts)
- Фронт: AuthProvider → useAuth() → AuthGate (Login или Layout)

## Telegram-бот
- grammY, long polling, тот же процесс что сервер
- `/start <token>` — привязка через invite token (activate → status='pending')
- `/my` — активные наряды исполнителя с inline-кнопками смены статуса
- `/all` — список всех нарядов
- Inline-кнопки: принять, в работе, выполнен, пауза, подробнее
- NotificationService: проверка каждый час, напоминание за NOTIFY_DAYS_BEFORE дней

## Импорт Excel/CSV
- ImportService: парсинг .xlsx (exceljs) и .csv (csv-parse), автоподбор колонок
- Визард: загрузка → маппинг → предпросмотр → импорт → отчёт об ошибках
- ImportBatch: rows_total, rows_ok, rows_failed, errors[] с номером строки

## Открытые вопросы
- Смысл `work_types.coefficient` и `naryads.in_settlement` — храним, показываем, расчётов не делаем.
- Исполнитель с `legacy_id = 23` — заглушка или реальный человек? Пока как обычный, без telegram_id.

## Деплой (Masterhost)
- `npm run build` → shared, web (dist), server (dist)
- В production сервер раздаёт `apps/web/dist` через `@fastify/static` + SPA fallback
- PM2: `ecosystem.config.cjs`, `--env-file=.env`
- Миграции: `tools/migrate-access.mjs` для переноса из Access (SQL-дампы DBeaver)

## Фазы
- [x] Фаза 0: структура, конфиги, миграции
- [x] Фаза 1: shared-контракт, in-memory бэкенд, REST API
- [x] Фаза 2: панель менеджера (все страницы SPA)
- [x] Фаза 3: MySQL-репозитории, JWT-авторизация
- [x] Фаза 4: Telegram-бот, очередь уведомлений
- [x] Фаза 5: импорт Excel/CSV
- [x] Фаза 6: перенос архива Access (скрипт готов)
- [x] Фаза 7: деплой-конфиг (pm2, статика)
