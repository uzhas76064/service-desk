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
  src/index.ts              Fastify, подключение маршрутов
  src/repos/interfaces.ts   Интерфейсы репозиториев
  src/repos/fixtures.ts     Синтетические фикстуры (50 нарядов)
  src/repos/memory/         In-memory реализации
  src/services/             Сервисный слой
  src/routes/               REST API маршруты
apps/web/                   SPA панели менеджера
packages/shared/
  src/schemas.ts            Zod-схемы (входные данные)
  src/types.ts              TypeScript-интерфейсы (сущности)
  src/statuses.ts           Статусы и переходы
  src/phone.ts              Нормализация телефонов
db/schema.sql               Схема-источник истины
db/migrations/              Нумерованные .sql файлы
tools/                      migrate-access.mjs
docs/reference/             Макет servis-desk-maket.html
```

## Команды
```bash
npm install                    # установка зависимостей
docker compose up -d           # запуск MySQL
npm run migrate                # миграции
npm run dev:server             # сервер (tsx watch)
npm run dev:web                # фронтенд (vite dev)
npm test                       # тесты
npm run lint                   # ESLint
npm run format                 # Prettier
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

## API (Фаза 1, in-memory)
Сервер стартует без MySQL: `npm run dev:server`.
```
GET    /api/naryads          ?status=&executor_id=&search=&page=&per_page=
GET    /api/naryads/:id
POST   /api/naryads          body: CreateNaryad
PUT    /api/naryads/:id      body: UpdateNaryad (version обязателен)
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

## Открытые вопросы
- Смысл `work_types.coefficient` и `naryads.in_settlement` — храним, показываем, расчётов не делаем.
- Исполнитель с `legacy_id = 23` — заглушка или реальный человек? Пока как обычный, без telegram_id.
- Формат Excel менеджера неизвестен — импорт через сопоставление колонок.

## Фазы
- [x] Фаза 0: структура, конфиги, миграции
- [x] Фаза 1: shared-контракт, in-memory бэкенд, REST API
- [ ] Фаза 2: панель менеджера (все страницы кроме импорта)
- [ ] Фаза 3: MySQL-репозитории, авторизация, журнал
- [ ] Фаза 4: Telegram-бот, очередь уведомлений
- [ ] Фаза 5: импорт Excel/CSV
- [ ] Фаза 6: перенос архива Access
- [ ] Фаза 7: выкладка на Masterhost
