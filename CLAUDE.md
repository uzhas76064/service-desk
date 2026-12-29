# Наряды ККТ — CLAUDE.md

## Новая выгрузка Access

- По решению пользователя сервер содержит только тестовые данные; перенос `exported-db-from-dbeaver/new` готовится в отдельную новую БД. Старую БД не очищать и не мигрировать. Команды на сервере пользователь выполняет сам.
- `tools/migrate-access.mjs` создаёт пакет SQL и manifest с SHA-256. `tools/import-access.mjs` проверяет точное имя БД, миграции и пустоту прикладных таблиц; без `--apply` выполняет только проверку. Запись — одной транзакцией, с версиями 1 и событиями создания. Повторный импорт запрещён.
- Миграция `014_access_clients.sql` добавляет `clients.legacy_id`: организации связываются по ключу Access, не по неуникальному ИНН. Повторяющиеся работы сохраняются количеством `qty`; коэффициенты берутся из выгрузки. Адреса/контакты доставки документов не превращаются в адреса установки/контакты обслуживания.
- Данные, SQL-пакет и архивы для передачи серверу остаются только в игнорируемом `out/`. Пустая выгрузка ККТ не даёт данных оборудования; работы без наряда в выгрузке учитываются в отчёте и не создают фиктивных нарядов.

## Фоновая нагрузка

- Итоговая проверка: 201/201 тестов с отдельной MySQL, сборка успешна, ESLint — 0 ошибок и 35 прежних предупреждений; headless Edge прошёл сценарий панели на ширине 390 px. Измерения, миграции 012–013 и ограничения: `docs/background-performance.md`.

- Ветка `codex/background-performance` основана на текущих карточках организаций/ККТ и предыдущем рефакторинге. Пустой тик портала читает кандидатов одним запросом без транзакции; пакет до 20 заданий сохраняет проверки срока и блокировки SKIP LOCKED внутри каждой транзакции. Интервалы 1/15 секунд не менялись.
- Курсор локальной синхронизации продвигается по всем обработанным событиям журнала; публичная история по-прежнему получает только смены статуса. Имя исполнителя и состояние наряда проверяются при каждом опросе.
- Web Push проверяет наличие готовых или истёкших заданий перед блокировкой и очисткой. Остановка приложения дожидается очистки клиентских сессий; одновременные запуски очистки исключены.
- `tools/start-local.mjs` использует тот же `createShutdown`, что основной сервер: фоновые onClose завершаются до закрытия пула, повторные SIGINT/SIGTERM объединяются. Сам локальный запуск с рабочей БД в автоматических проверках не выполняется.
- Миграция `013_web_push_expiry.sql` индексирует срок жизни push-заданий. Проверка очереди из 2000 отложенных записей: 2001 → 0 чтений полным проходом за тик. Просроченные задания удаляются и при будущем due_at, действующие отложенные сохраняются.
- Миграция `012_background_reads.sql` хранит вычисленный размер файла и добавляет индекс журнала `(naryad_id,id)`. Метаданные карточки читаются без content; байты существующего вложения проверены до/после миграции на отдельной MySQL. Рабочую БД автоматически не мигрировать.
- Для воспроизводимых замеров используйте `tools/measure-background.mjs` только с пустыми тестовыми очередями одноразовой `portal_test` и `PERFORMANCE_MYSQL_TEST=1`. На отдельной MySQL прошли 25 интеграционных проверок, включая пропуск заблокированного задания, курсор, новые статусы, имя исполнителя и размеры файлов.
- Код формы, карточки и справочников панели загружается через React.lazy при переходе; главный список остаётся в начальном пакете. Suspense и обработчик ошибок ограничены содержимым раздела: навигация сохраняется, при ошибке загрузки доступно обновление страницы.
- Модули shared содержат определения и функции без внешних побочных эффектов; `sideEffects: false` позволяет сборщику исключать неиспользуемые схемы. Проверяйте это условие при добавлении модулей с инициализацией глобального состояния.
- Ответ 401 защищённого API завершает сессию панели, очищает Query cache и останавливает polling. Ошибочный пароль на login не завершает действующую сессию. Независимые инвалидации кабинета выполняются параллельно.
- Переписка сотрудника использует отдельный HTTP-клиент; её 401 также завершает сессию панели через общий счётчик версии сессии. Клиентский кабинет сохраняет собственную обработку сессии.
- Запоздалый 401 запроса, начатого до успешного login/logout, не завершает новую сессию. Проверка прав на сервере по-прежнему выполняется на каждом запросе.
- В фильтрации кабинета устранён повторный поиск строки в массиве активных записей; результаты и сортировка сохранены. `tools/measure-overview.mjs <исходный-хеш>` сравнивает реальный участок обработки списка до/после на одинаковых данных.
- `tools/verify-performance-browser.mjs` проверяет production-сборку в отдельном headless Edge на in-memory сервере. Сценарий охватывает маршруты, сохранение наряда, архив, выход и мобильную ширину; рабочий браузер не используется.

## Карточки организаций и справочник ККТ

- Ветка `codex/organization-cards-kkt` продолжает текущее состояние проекта, включающее `origin/master` и последние изменения интерфейса. Организации показаны списком с поиском. Карточка содержит наименование, ИНН, контактное лицо, основной и дополнительный телефоны, несколько редактируемых адресов установки.
- Миграция `011_organization_cards_kkt.sql` расширяет `clients`, создаёт `kkts` (только название) и добавляет `naryads.kkt_id`. Создание и изменение карточки с адресами выполняется в транзакции. Существующие адреса сохраняют ID, тексты уже сохранённых нарядов не меняются.
- В форме наряда `Autocomplete` предлагает организации по названию/ИНН и ККТ по названию, поддерживает мышь, стрелки, Enter, Escape и ручной ввод. Выбор организации подставляет контакты и единственный адрес; при нескольких адресах пользователь выбирает нужный. Изменение текста вручную снимает связь со справочником.
- API: `PUT /api/organizations/:id`, `GET/POST /api/kkts`, `PUT /api/kkts/:id`; чтение доступно сотрудникам, запись — администратору. Сервер проверяет существование выбранных связей. Наряд хранит ID и текстовые снимки, прежние записи и импорт поддерживаются.
- Проверено: 190 тестов прошли без пропусков, включая 21 MySQL-проверку на отдельной временной `portal_test` (MySQL 8.4, порт 13309). Все 11 миграций применились, повторный запуск мигратора не меняет схему. Четыре проверки `e2e/directories-mysql.test.ts` подтверждают сохранение карточек и снимков наряда после закрытия пула и перезапуска, откат карточки при ошибке адресов, версии/журнал/FK при смене ККТ и уникальность названий. Сборка успешна, ESLint — 0 ошибок и 35 прежних предупреждений. Браузер Edge с отдельным профилем и данными в памяти: создание/редактирование организации, два адреса, ККТ только по названию, выбор с клавиатуры, сохранение связей в наряде; просмотр на 1365 и 390 px.

## Рефакторинг производительности

- Ветка `codex/refactor-performance` включает архив и сохранение фильтров из текущей ветки поверх `origin/master`. Поиск панели сохраняет текст в URL сразу и отправляет запрос после паузы 300 мс. Архив загружается только при открытии, с серверной пагинацией; будущие даты сохраняют собственные заголовки.
- API панели типизирован контрактами shared. `PublicExecutor` описывает ответ справочника без invite-токена, с необязательным признаком веб-аккаунта. Multipart-загрузки используют общий обработчик ошибок и не задают Content-Type вручную.
- Проверка первой группы: TypeScript и 16 тестов проходят. Сценарий быстрого ввода семи символов: 8 → 2 HTTP-вызова с учётом первоначальной загрузки.
- Состав работ MySQL записывается одним SELECT коэффициентов и одним пакетным INSERT в исходной транзакции. Порядок и повторы сохраняются; ошибки FK откатывают наряд, состав, версию и журнал. `coefficient` в позиции имеет тип `number | string`, поскольку MySQL DECIMAL возвращается строкой; формат существующего API сохранён.
- `/api/auth/me` использует публичные поля пользователя, уже проверенного middleware в том же запросе. Активность, роль и привязка по-прежнему читаются из БД на каждом запросе; межзапросного кэша нет.
- Измерение `tools/measure-refactor.mjs` допускает только отдельную `portal_test` с флагом `PERFORMANCE_MYSQL_TEST=1`. MySQL-тесты запускаются с `--no-file-parallelism`: параллельные файлы создают общие синтетические уведомления и мешают проверкам счётчиков.
- Списки и уведомления кабинета опрашивает только `Cabinet`, с прежним интервалом 10 секунд. `Overview` и `Notifications` получают данные и состояние загрузки через props. Открытие панели уведомлений и возврат из профиля не создают повторный запрос. Модальный диалог с управлением фокусом выделен в `portal/Dialog.tsx`.
- Завершение процесса объединяет повторные сигналы и закрывает пул только после `app.close()` и его фоновых задач. Ошибка остановки бота или onClose не пропускает освобождение остальных ресурсов. Импорт возвращает обновлённый пакет из `updateCounts`, без повторного SELECT того же пакета.
- Итог: 180/180 тестов с отдельной MySQL и последовательным запуском, сборка успешна, ESLint — 0 ошибок и 35 предупреждений вместо 106. Контролируемый локальный замер создания наряда с 12 позициями: медиана 21,96 → 10,81 мс; это не прогноз production. Подробности и оставшиеся ограничения — `docs/refactor-performance.md`.

## Проект
Онлайн-замена MS Access для управления нарядами на обслуживание ККТ (контрольно-кассовой техники).
Менеджер и исполнитель работают в веб-панели. Веб-аккаунт исполнителя связан с записью справочника через `users.executor_id`.

## Стек
- **Бэкенд:** Node.js 22, TypeScript (strict), Fastify 5
- **БД:** MySQL 8.4, `mysql2/promise`, чистый SQL, репозитории с интерфейсами
- **Бот:** grammY, long polling, один процесс с HTTP-сервером
- **Фронтенд:** Vite 6, React 19, React Router 7, TanStack Query, react-hook-form + zod
- **Стили:** CSS с переменными, без UI-фреймворков
- **Тесты:** Vitest и интеграционные проверки на отдельной MySQL
- **Валидация:** zod (схемы в `packages/shared`)
- **Импорт:** ExcelJS (.xlsx), csv-parse (.csv/.tsv)
- **Деплой:** PM2, `@fastify/static` для SPA

## Структура
```
apps/server/
  src/index.ts              Точка входа: buildApp() + bot + notifications + listen
  src/app.ts                buildApp(): Fastify, выбор repo mode, маршруты, SPA fallback
  src/auth.ts               JWT: signToken, verifyToken, requireAuth, cookie sd_token
  src/db.ts                 MySQL connection pool (getPool/closePool)
  src/migrate.ts            Раннер миграций (schema_migrations)
  src/repos/interfaces.ts   Интерфейсы: INaryadRepo, IExecutorRepo, IWorkTypeRepo,
                            ITemplateRepo, IUserRepo, IImportBatchRepo
  src/repos/fixtures.ts     Фикстуры: 50 нарядов, 5 исполнителей, 2 пользователя
  src/repos/memory/         In-memory реализации (REPO=memory)
  src/repos/mysql/          MySQL реализации (FOR UPDATE, транзакции, FULLTEXT)
  src/services/
    naryad.service.ts       Бизнес-логика нарядов
    import.service.ts       Парсинг Excel/CSV, автоподбор колонок, построчный импорт
  src/routes/
    auth.ts                 POST /api/auth/login|logout, GET /api/auth/me (rate limiting)
    naryads.ts              CRUD + статусы + grab
    executors.ts            CRUD + invite + activate + status
    work-types.ts           CRUD
    templates.ts            CRUD + DELETE
    import.ts               multipart upload: parse, run, batches
  src/bot/
    index.ts                grammY бот: /start, /my, /all, /help, inline-кнопки статусов
    notifications.ts        NotificationService: напоминания за N дней до planned_date
apps/web/
  src/App.tsx               BrowserRouter, QueryClient, AuthProvider, AuthGate, маршруты
  src/Layout.tsx            Topbar (имя + Выход), навигация (5 разделов)
  src/auth.tsx              AuthProvider + useAuth hook (login/logout/me)
  src/api.ts                Fetch-обёртка: credentials:'include', ApiError, все эндпоинты
  src/hooks.ts              useFilterParams (синхронизация фильтров с URL)
  src/utils.ts              formatDate() — DD.MM.YYYY из ISO/YYYY-MM-DD
  src/styles.css            Дизайн из макета (оранжевая палитра)
  src/pages/
    Login.tsx               Форма входа (логин/пароль)
    naryads/
      index.ts              Barrel: NaryadList, NaryadDetail, NaryadForm
      NaryadList.tsx         Оркестратор списка: запросы, сортировка, пагинация, хоткеи
      NaryadFilters.tsx      Панель фильтров (статус, исполнитель, даты, выезд, просроченные)
      NaryadTable.tsx        Таблица с группировкой по датам, быстрое назначение
      NaryadDetail.tsx       Оркестратор карточки: запросы, мутация статуса
      NaryadInfo.tsx         Информация наряда: поля, work items, журнал событий
      StatusActions.tsx      Кнопки смены статуса, модальные окна
      NaryadForm.tsx         Создание/редактирование: выбор шаблона
      WorkItemsEditor.tsx    Редактор видов работ в наряде (add/remove)
    executors/
      index.ts              Barrel: ExecutorList
      ExecutorList.tsx       CRUD исполнителей, invite-ссылка, вкл/выкл
      ExecutorForm.tsx       Модальная форма исполнителя
    work-types/
      index.ts              Barrel: WorkTypeList
      WorkTypeList.tsx       CRUD видов работ (coefficient, sort, active)
    templates/
      index.ts              Barrel: TemplateList
      TemplateList.tsx       CRUD шаблонов (+ удаление)
    import/
      index.ts              Barrel: ImportPage
      ImportPage.tsx         Визард-контейнер: загрузка → маппинг → результат
      MappingStep.tsx        Маппинг колонок + предпросмотр
      ImportResult.tsx       Результат импорта: статистика + ошибки
      ImportHistory.tsx      История пакетов импорта
  src/components/
    StatusBadge.tsx          Бейджи статусов и приоритетов
    Modal.tsx                Модальное окно
    Toast.tsx                Уведомления (ToastProvider + useToast)
    Confirm.tsx              Диалог подтверждения
packages/shared/
  src/schemas.ts            Zod-схемы (CreateNaryad, UpdateNaryad, ChangeStatus и др.)
  src/types.ts              TypeScript-интерфейсы (Naryad, Executor, User, ImportBatch и др.)
  src/statuses.ts           Статусы, таблица переходов, canTransition()
  src/phone.ts              normalizePhone() → +7XXXXXXXXXX
db/schema.sql               Схема БД — источник истины (11 таблиц)
db/migrations/
  001_init.sql              Полная схема + seed видов работ
  002_seed_admin.sql        Начальный пользователь admin
tools/migrate-access.mjs    Скрипт переноса из Access (SQL-дампы из DBeaver)
ecosystem.config.cjs        PM2 конфиг для production
docker-compose.yml          MySQL 8.4 для разработки
docs/reference/             Макет servis-desk-maket.html
```

## Команды
```bash
npm install                    # установка всех зависимостей (workspaces)
docker compose up -d           # запуск MySQL для разработки
npm run migrate                # применить SQL-миграции
npm run dev:server             # пересобирает shared, затем запускает сервер на :3000
                               # С DB_HOST в .env → MySQL; без → in-memory
npm run dev:web                # фронтенд на :5173 (vite, прокси /api → :3000)
npm test                       # основной набор Vitest
npm run lint                   # ESLint
npm run format                 # Prettier
npm run build                  # сборка: shared → web → server
npm start                      # продакшен: node --env-file=.env
pm2 start ecosystem.config.cjs # продакшен через PM2
```

## Схема данных
Источник истины: `db/schema.sql`. 11 таблиц:
- `users` — пользователи панели (admin/manager)
- `executors` — исполнители (привязка через Telegram)
- `clients` — справочник клиентов
- `work_types` — виды работ (24 записи, с coefficient)
- `naryads` — наряды (основная таблица)
- `naryad_work_items` — виды работ в наряде (M:N)
- `naryad_events` — журнал всех изменений
- `naryad_photos` — фото от исполнителей
- `naryad_templates` — шаблоны нарядов
- `import_batches` — пакеты импорта Excel/CSV
- `notifications_outbox` — очередь сообщений в Telegram

Изменения — через нумерованные `.sql` миграции в `db/migrations/`.
Раннер: `apps/server/src/migrate.ts`, таблица `schema_migrations`.

## Статусы наряда
```
new → assigned → accepted → in_progress → done
         ↕                    ↕
       new (откат)         on_hold (пауза)
```
- `new` → `assigned`, `accepted`, `cancelled`
- `assigned` → `accepted`, `new` (откат), `cancelled`
- `accepted` → `in_progress`, `on_hold`, `cancelled`
- `in_progress` → `done`, `on_hold`, `cancelled`
- `on_hold` → `accepted`, `in_progress`, `cancelled`
- `done` → `in_progress` (только менеджер, возврат в работу)
- `cancelled` — конечный статус, выхода нет

Таблица переходов: `packages/shared/src/statuses.ts`.

## Бизнес-правила
- В форме наряда доступны все записи справочника исполнителей с пометками статуса. В панели рабочие этапы отмечаются для назначенного исполнителя. История показывает автора действия отдельно от исполнителя.
- Каждое изменение наряда = транзакция + запись в `naryad_events`.
- Оптимистичная блокировка: `naryads.version` инкрементируется при каждом обновлении. Если версия не совпадает — конфликт (409).
- Взятие из пула: `grabFromPool()` — ставит `status='accepted'` + `executor_id` атомарно.
- Создание с `executor_id` → автоматически `status='assigned'`. Создавать, копировать и импортировать наряды могут администраторы и менеджеры без привязки к исполнителю. Сервер проверяет привязку для прямого создания и запуска импорта.
- Главная страница использует `GET /api/naryads?scope=current`. Период берётся по Москве и охватывает весь текущий год. С января по март включительно также учитывается октябрь–декабрь прошлого года. Основная дата — плановая, для наряда без неё используется дата создания. Фильтры сужают этот период.
- Страница `/my-naryads` использует `scope=mine`. Сервер берёт идентификатор исполнителя из сессии и возвращает его наряды в статусах `accepted` и `in_progress` за все даты.
- Телефоны нормализуются к `+7XXXXXXXXXX` (`packages/shared/src/phone.ts`).
- Уведомление исполнителю — за `NOTIFY_DAYS_BEFORE` дней до `planned_date`, а не при назначении.
- Поле `description` (бывшее «Заметки» в Access) может содержать секреты (ключи лицензий, пароли). Не слать целиком в бот/логи, в журнале событий — только факт изменения.
- Данные Access не коммитятся в git никогда.
- Секреты только из переменных окружения. Никаких ключей, паролей и данных Access в репозитории, тестах и логах.

## Авторизация
- Справочник «Исполнители» доступен сотрудникам для чтения. Только активный администратор может добавлять и редактировать исполнителей, менять их статус, приглашать в Telegram и выдавать веб-вход. Сервер сверяет актуальную роль с записью пользователя. Назначение нарядов остаётся рабочей операцией.
- Администратор создаёт веб-аккаунт для записи справочника. Логин уникален, пароль хранится как bcrypt-хеш. Миграция 003 связывает `users.executor_id` с исполнителем. При наличии связанного аккаунта отображается «Вход выдан».
- Веб-аккаунт исполнителя имеет роль `manager` и доступ к обычным разделам панели. Статус регистрации Telegram не определяет доступ к веб-панели.
- «Назначить себе» в карточке свободного наряда атомарно переводит его в «Принят» и пишет событие от исполнителя. В форме нового наряда эта кнопка выбирает исполнителя перед сохранением. Обычные отметки панели сохраняют автора как веб-пользователя.
- JWT: `signToken()` / `verifyToken()` в `apps/server/src/auth.ts`
- Секрет: переменная `JWT_SECRET` (в разработке: `dev-secret-change-me`)
- Cookie: httpOnly `sd_token`, время жизни 8 часов, `secure` в production
- Rate limiting: 5 попыток / 15 мин на IP (module-level `Map` в `auth.ts`)
- Middleware: `requireAuth` — preHandler для всех маршрутов кроме login и health
- Фикстуры: **admin** / admin123, **manager** / admin123 (bcrypt hash в `fixtures.ts`)
- Фронт: `AuthProvider` → `useAuth()` → `AuthGate` (показывает `Login` или `Layout`)

## API
Режим репозитория: `REPO=memory` — in-memory (без MySQL); `DB_HOST` задан — MySQL; по умолчанию — memory.
Авторизация: JWT в httpOnly cookie `sd_token`. Все маршруты кроме login и health требуют `requireAuth`.

```
GET    /api/health               → { status, repo }

POST   /api/auth/login           body: { login, password }  (rate limit: 5/15min per IP)
POST   /api/auth/logout
GET    /api/auth/me              → User (без password_hash)

GET    /api/naryads              ?status=&executor_id=&search=&page=&per_page=
                                 &is_onsite=&date_from=&date_to=&overdue=
GET    /api/naryads/:id          → NaryadDetail (с work_items, events, photos)
POST   /api/naryads              body: CreateNaryad
PUT    /api/naryads/:id          body: UpdateNaryad (version обязателен)
POST   /api/naryads/:id/status   body: ChangeStatus { status, version, comment?, ... }
POST   /api/naryads/:id/grab     body: { executor_id }

GET    /api/executors            → Executor[]
POST   /api/executors            body: CreateExecutor
PUT    /api/executors/:id        body: UpdateExecutor
POST   /api/executors/:id/invite → { invite_url }
POST   /api/executors/:id/status body: { status }

GET    /api/work-types           → WorkType[]
POST   /api/work-types
PUT    /api/work-types/:id

GET    /api/templates            → NaryadTemplate[]
POST   /api/templates
PUT    /api/templates/:id
DELETE /api/templates/:id

POST   /api/import/parse         multipart (file) → { headers, preview, suggestedMapping }
POST   /api/import/run           multipart (file + mapping JSON) → ImportBatch
GET    /api/import/batches       → ImportBatch[]
GET    /api/import/batches/:id   → ImportBatch
```

## Telegram-бот
- grammY, long polling, общий процесс с HTTP-сервером
- Запускается только при наличии `BOT_TOKEN` в env
- `/start <token>` — привязка через invite-ссылку (activate → status='pending')
- `/start` — приветствие для зарегистрированных / незнакомых
- `/my` — активные наряды исполнителя с inline-кнопками (принять, в работу, выполнен, пауза, подробнее)
- `/all` — список всех нарядов исполнителя
- `/help` — справка по командам
- Callback queries: `status:{id}:{newStatus}` — смена статуса, `detail:{id}` — подробности
- `NotificationService`: проверка раз в минуту, напоминание за `NOTIFY_DAYS_BEFORE` дней до `planned_date`
- Уведомляет только по нарядам со статусом `assigned` / `accepted` и привязанным `executor.telegram_id`

## Импорт Excel/CSV
- `ImportService` в `apps/server/src/services/import.service.ts`
- Форматы: `.xlsx` (ExcelJS), `.csv`/`.tsv` (csv-parse)
- Автоподбор колонок: `KNOWN_FIELDS` — словарь русских и английских имён полей
- Парсинг дат: `YYYY-MM-DD` и `DD.MM.YYYY` (с `/` и `.`)
- Визард на фронте: загрузка → маппинг колонок → предпросмотр → импорт → отчёт
- `ImportBatch`: `rows_total`, `rows_ok`, `rows_failed`, `errors[]` с номером строки

## Тесты (123)
Vitest, `globals: true`. Серверные — node, фронтенд — jsdom. Setup: `apps/web/src/test-setup.ts`.

### Модульные тесты
```
packages/shared/src/phone.test.ts       — 7  (нормализация телефонов)
packages/shared/src/statuses.test.ts    — 7  (переходы статусов)
apps/web/src/utils.test.ts              — 8  (formatDate: ISO, datetime, null, edge cases)
apps/server/src/services/naryad.service.test.ts  — 5  (жизненный цикл, on_hold, cancelled)
apps/server/src/services/import.service.test.ts  — 2  (парсинг CSV, импорт с подсчётом)
```

### Маршрутные тесты (Fastify inject)
```
apps/server/src/routes/naryads.test.ts   — 19 (CRUD, фильтры, статусы, версии, grab, 401)
apps/server/src/routes/executors.test.ts — 7  (CRUD, invite, disable)
apps/server/src/routes/work-types.test.ts — 4 (CRUD)
apps/server/src/routes/templates.test.ts — 4  (CRUD + DELETE)
apps/server/src/routes/auth.test.ts      — 8  (login/logout/me, rate limit, токены)
apps/server/src/routes/import.test.ts    — 5  (парсинг CSV, импорт, ошибки)
apps/server/src/bot/bot.test.ts          — 6  (invite flow, статусы, grab)
```

### Тесты компонентов (React + Testing Library)
```
apps/web/src/components/StatusBadge.test.tsx — 5  (метки, CSS-классы, fallback)
apps/web/src/components/Modal.test.tsx       — 6  (рендер, footer, закрытие overlay/кнопка)
apps/web/src/components/Confirm.test.tsx     — 7  (кнопки, danger/primary, callback)
apps/web/src/components/Toast.test.tsx       — 4  (показ, тип, авто-удаление по таймеру)
```

### Снапшот-тесты
```
apps/web/src/components/snapshot.test.tsx — 13 (StatusBadge ×7, PriorityBadge ×2, Modal ×2, Confirm ×2)
```

### Сквозные тесты (E2E через Fastify inject)
```
apps/server/src/e2e/full-flow.test.ts — 6  (полный цикл наряда, исполнители, виды работ, шаблоны, auth flow)
```

### Инфраструктура
- `vitest.config.ts`: `environmentMatchGlobs` — jsdom для `apps/web/**`, node для остального
- `apps/web/src/test-setup.ts`: `@testing-library/jest-dom/vitest` матчеры
- `apps/server/src/test-utils.ts`: `loginAsAdmin()`, `extractCookie()` — хелперы авторизации
- Серверные тесты используют Fastify `inject()` с in-memory репозиториями (`buildApp()` из `app.ts`)

## Переменные окружения (.env.example)
```
DB_HOST=localhost              # MySQL хост
DB_PORT=3306                   # MySQL порт
DB_USER=servicedesk            # MySQL пользователь
DB_PASSWORD=servicedesk        # MySQL пароль
DB_NAME=servicedesk            # MySQL база данных
JWT_SECRET=change-me-in-production  # Секрет JWT
BOT_TOKEN=                     # Telegram Bot API токен (пусто = бот не запускается)
PORT=3000                      # HTTP порт
NODE_ENV=development           # production для продакшена
NOTIFY_DAYS_BEFORE=3           # За сколько дней напоминать
NOTIFY_HOUR_MSK=9              # Час отправки (MSK)
UPLOADS_DIR=./uploads          # Директория загрузок
```

## Запрещённые зависимости
ORM (Prisma, TypeORM, Sequelize), Redis, GraphQL, микросервисы, Docker для продакшена, husky/commitlint, semantic-release, UI-библиотеки (MUI, Ant Design, Chakra).

## Терминология
«Наряд», не «заявка». Интерфейс и сообщения на русском. Идентификаторы в коде на английском.

## Цветовая палитра (из макета)
```css
--bg:#f4a26a; --mid:#fce9d8; --tx:#5f4a35; --st:#8a4a1c;
--ac:#e8741a; --er:#c0271b; --gd:#e0c3a6
```
Шрифт ≥13px (таблицы ≥12px), системный стек, без Google Fonts.

## Миграция из Access
Данные перенесены из MS Access через DBeaver → SQL дампы → `tools/migrate-access.mjs`.

### Процесс
1. Экспорт таблиц из Access через DBeaver (SELECT * с первичными ключами) в SQL INSERT
2. Файлы экспорта → `exported-db-from-dbeaver/` (в `.gitignore`, содержит персональные данные)
3. После `npm -w packages/shared run build` запустите `node tools/migrate-access.mjs exported-db-from-dbeaver`. Скрипт разбирает дампы, маскирует секреты из поля «Заметки» и формирует в `out/`:
   - `01_executors.sql` — 12 исполнителей (5 реальных, 4 виртуальных, 3 неизвестных)
   - `02_naryads.sql` — 2094 наряда с привязкой executor через legacy_id
   - `03_work_items.sql` — 2421 связь наряд→вид работы
   - `04_work_types_legacy.sql` — привязка legacy_id к существующим work_types
   - `review.csv` — наряды с замаскированными секретами для проверки
4. Импорт SQL в MySQL:
   ```bash
   docker exec -i service-desk-mysql-1 mysql -u servicedesk -pservicedesk --default-character-set=utf8mb4 servicedesk < out/04_work_types_legacy.sql
   docker exec -i service-desk-mysql-1 mysql -u servicedesk -pservicedesk --default-character-set=utf8mb4 servicedesk < out/01_executors.sql
   docker exec -i service-desk-mysql-1 mysql -u servicedesk -pservicedesk --default-character-set=utf8mb4 servicedesk < out/02_naryads.sql
   docker exec -i service-desk-mysql-1 mysql -u servicedesk -pservicedesk --default-character-set=utf8mb4 servicedesk < out/03_work_items.sql
   ```

### Важно
- SQL файлы должны начинаться с `SET NAMES utf8mb4;` для правильной кодировки
- `--default-character-set=utf8mb4` обязателен при docker exec mysql
- Без этого — двойная кодировка UTF-8 (кракозябры в русском тексте)
- `exported-db-from-dbeaver/` и `out/` в `.gitignore` — содержат персональные данные

### Статистика
- 2094 наряда (1779 завершённых, 315 открытых, 149 просроченных)
- 12 исполнителей с legacy_id (5 реальных людей + виртуальные: Плановое ТО, Партнеры, Срочная, Свободная)
- 29 нарядов с замаскированными секретами в «Заметках»
- 520 нарядов без телефона (phone=NULL)

## Деплой (Masterhost)
1. `npm run build` — собирает shared → web (dist) → server (dist)
2. В production сервер раздаёт `apps/web/dist` через `@fastify/static` + SPA fallback (не-API 404 → `index.html`)
3. PM2: `ecosystem.config.cjs`, `node_args: '--env-file=.env'`, `max_memory_restart: '256M'`

## Технические заметки
- `app.ts`: Fastify declaration merging для типизации `appContext` (вместо `as any`)
- `import.service.ts`: `buffer as unknown as ArrayBuffer` для совместимости ExcelJS с Node 22
- MySQL-драйвер (`mysql2`) возвращает DATE как ISO datetime строки (`2024-01-10T00:00:00.000Z`), фронт обрезает до даты в `formatDate()`
- Dev-сервер: `tsx watch --env-file=../../.env` в `apps/server/package.json` — загружает `.env` из корня

## Открытые вопросы
- Смысл `work_types.coefficient` и `naryads.in_settlement` — храним, показываем, расчётов не делаем.
- Виртуальные исполнители (Плановое ТО, Партнеры, Срочная, Свободная) — legacy из Access, пока disabled.
- Исполнители №12, №17, №21 — имена неизвестны (нужно уточнить).

## Фазы
- [x] Фаза 0: структура, конфиги, миграции
- [x] Фаза 1: shared-контракт, in-memory бэкенд, REST API
- [x] Фаза 2: панель менеджера (все страницы SPA)
- [x] Фаза 3: MySQL-репозитории, JWT-авторизация, журнал
- [x] Фаза 4: Telegram-бот, очередь уведомлений
- [x] Фаза 5: импорт Excel/CSV
- [x] Фаза 6: перенос архива Access (скрипт готов)
- [x] Фаза 7: деплой-конфиг (PM2, статика, production build)
- [x] Фаза 8: миграция данных из Access в MySQL (2094 наряда, 12 исполнителей)
## Работа с Git

- Архив сотрудников находится в `/archive`: `GET /api/naryads?scope=archive` выбирает только `done` и `cancelled`. `scope=active` и запрос без scope выбирают только открытые наряды за все даты; `scope=current` сохраняет прежнее ограничение периода, также без закрытых. `scope=mine` по-прежнему возвращает свои `accepted` и `in_progress`. Фильтр статусов применяется в репозитории до COUNT и LIMIT; для отбора в MySQL предусмотрен существующий индекс `(status, planned_date)`. Архив загружается по страницам только при открытии и изменении фильтров; после ухода его кэш удаляется, фонового обновления при фокусе и reconnect нет. Физический перенос, отдельный флаг и миграция БД не нужны. Завершение и возобновление сохраняют обычные транзакции и журнал. Будущие наряды на главной группируются по датам без заголовка «Позже».
- Название наряда остаётся необязательным. Shared-схема преобразует отсутствующее или null-название в пустую строку для совместимости с `naryads.title NOT NULL` и типом `Naryad.title`; максимальная длина — 500 символов.

- Панель сотрудников устанавливается как PWA с `manifest.webmanifest` и `sw.js`. Сервер раздаёт тот же интерфейс для ПК и телефона. Service worker обрабатывает push и переходы в карточку; ответы API и рабочие данные в офлайн-кэше не хранятся.
- Web Push работает через MySQL после миграции 009 и настройки `WEB_PUSH_PRIVATE_KEY` и `WEB_PUSH_SUBJECT`. Исполнитель подписывается на каждом устройстве, веб-аккаунт которого связан с `users.executor_id`. Записи очереди создаются в транзакциях нарядов и клиентских ответов. Публикуется только тип события и номер наряда. Не добавляй адрес, контакты или описание в push. Истёкшие подписки удаляются автоматически.
- Миграция 010 добавляет `order_notifications`. Событие создания сохраняется для каждого активного связанного аккаунта, последующее назначение — для назначенного исполнителя. При создании с исполнителем назначенный получает текст о назначении. Уведомления в панели обновляются каждые 15 секунд и доступны без разрешения на Web Push. API возвращает последние 30 записей, счётчик непрочитанных и позволяет отметить их прочитанными до выбранной записи.
- В поддерживаемом обычном браузере на Android и ПК нажмите «Включить уведомления браузера» после входа. На iPhone и iPad требуется открыть сайт с экрана «Домой». Для новых событий используются панель и Web Push.
- Тесты границ периода находятся в `packages/shared/src/calendar.test.ts`, прав и списка исполнителя — в `apps/server/src/routes/executor-orders.test.ts` и `apps/web/src/pages/naryads/NaryadList.test.tsx`. Для проверки ленты и очереди используйте `PORTAL_MYSQL_TEST=1` с отдельной базой `portal_test`. Тест проверяет адресатов и состояние подписки с подменённой отправкой push.

- После ревью MySQL хранит пакеты импорта и ошибки строк (007), наряды связываются с пакетом. XLSX читает даты из ячеек, CSV поддерживает запятые и точки с запятой. Импорт читает первый лист с заголовками в первой строке. Нестандартные книги со служебной шапкой или квартальными колонками требуют отдельных правил.
- Версия и журнал наряда меняются в одной транзакции, в том числе при изменении только видов работ. Даты хранятся без часового пояса, группировка и просрочка рассчитываются по Москве. Копия наряда открывается без даты и исполнителя.
- API сверяет активность, роль и привязку исполнителя по текущей записи пользователя. Права на изменение справочников исполнителей, организаций и видов работ закреплены за администратором. Неавторизованные запросы и внутренние ошибки используют разные коды ответов. SQL и его значения не выводятся в журнал запроса.
- Telegram: `BOT_USERNAME` задаёт имя для ссылки. Приглашение одноразовое, после привязки администратор подтверждает регистрацию. Бот обрабатывает личные чаты, показывает пул и запрашивает текст перед закрытием или откладыванием. Напоминания в MySQL используют `notifications_outbox` (008), окно по Москве и до пяти попыток. Если Telegram принял сообщение, а процесс завершился до сохранения результата, повторная доставка возможна.
- Перед запуском с MySQL сервер проверяет применённые миграции. `npm run migrate` загружает корневой `.env`; локальное меню автоматически обновляет только тестовую БД. В production необходимы MySQL и собственный `JWT_SECRET`; стартовый пароль заблокирован, процедура замены описана в README. Архивный скрипт использует сборку shared (`npm -w packages/shared run build`) и добавляет `SET NAMES utf8mb4` в SQL.

- Раздел «Организации» использует `clients` и адреса из `client_addresses` (миграции 006, 011). Администратор создаёт и редактирует полные карточки с контактами и несколькими адресами; сотрудники выбирают их в наряде через поиск по названию или ИНН. Справочник доступен через `GET/POST /api/organizations`, `PUT /api/organizations/:id`, добавление отдельного адреса — `POST /api/organizations/:id/addresses`. Наряд хранит `client_id` и снимки названия, контактов и выбранного адреса. Ручной ввод и ранее сохранённые наряды поддерживаются.

- Локальное переключение MySQL на Windows: `start-local.cmd` (`npm run local`). Пункт 1 запускает отдельный Compose-проект на 3307, применяет миграции к `servicedesk_test` и раздаёт панель на 127.0.0.1:3010. Пункт 2 читает рабочий `.env`, раздаёт панель на localhost:3011 и не запускает миграции. Оба режима доступны только локально и не запускают Telegram-бота.

- Инструкция для чистого клона и обновления на другом ПК находится в `README.md`. Устанавливай версии из lockfile через `npm ci`. После обновления зависимостей не применяй `npm audit fix --force` автоматически.
- Сервер использует `bcrypt@6.0.0`. Пакет содержит готовые нативные модули для поддерживаемых платформ, включая Windows x64. Ручная пересборка bcrypt при штатной установке не нужна. Существующие bcrypt-хеши остаются совместимыми.

- Для каждой крупной задачи и каждого исправления создавай отдельную ветку `codex/...` от актуальной `master`. После проверки сохраняй изменения отдельным коммитом и обновляй этот файл.
- Получай обновления на других компьютерах через Git. После подключения приватного `origin` первый раз используй `git clone`, затем из `master` запускай `git pull --ff-only`. Если проект уже клонирован, достаточно подключить `origin` и настроить отслеживание `origin/master`.
- После обновления запускай `npm ci`, если изменились зависимости, и `npm run migrate`, если появились новые миграции. Конфигурацию `.env`, дампы и содержимое базы храни отдельно от репозитория.
- Меняй версию при выпуске релиза или изменении контракта, которое требует новой версии. Для обычных внутренних изменений достаточно коммита.

## Фильтры и сортировка списков

- `useFilterParams` сохраняет параметры списка в `sessionStorage` отдельно для пользователя и пути раздела. При возврате по адресу без параметров восстанавливаются фильтры, поиск, сортировка и номер страницы. Параметры прямой ссылки имеют приоритет; очищенные фильтры также сохраняются. При недоступном хранилище фильтры работают через URL.
- В «Нарядах» и «Моих нарядах» плановая дата по умолчанию сортируется по убыванию. При выборе колонки даты первым включается убывание; повторный клик меняет направление. Архив по умолчанию сохраняет сортировку по номеру по убыванию.
- Проверено: 155 тестов прошли, 14 интеграционных тестов пропущены; `npm run build` и `npm run lint` завершились успешно (линтер с предупреждениями).

## Клиентский кабинет

- Ветка задачи `codex/customer-portal`. Клиентский вход `/portal/`, собственная серверная cookie и API `/api/portal`. В карточке связанного наряда доступна публичная переписка `/api/portal-correspondence/:id`.
- Серверные модули `apps/server/src/portal/`, интерфейс `apps/web/src/portal/`, схемы `packages/shared/src/portal.ts`. Инструкции запуска — `README.md`, контракт — `docs/openapi.json`, анализ неизменённого HTML — `docs/source-analysis.md`.
- Для включения необходимы MySQL, миграции 004–005 и `PORTAL_ADAPTER=local`. Demo разрешён только вне production. В рабочей среде требуются HTTPS origin и JWT_SECRET от 32 символов.
- Уникальный `portal_key` сохраняется одновременно с созданием наряда. Очередь переживает перезапуск, после восьми ошибок требует административного retry. Публичные тексты и файлы доступны по проверенной связи заявки с нарядом. Внутренний журнал не возвращается клиенту.
- Учётные записи клиента создаются серверной утилитой `portal/admin.js` по профилю и паролю из окружения. Сведения клиента и пароли в Git не добавляются.
- Проверено 138 тестов при `REPO=memory`, `PORTAL_MYSQL_TEST=1` и подключении к отдельной MySQL `portal_test`. Без флага 12 новых MySQL-тестов пропускаются. Рабочая база при проверке не использовалась.

## Оформление клиентского кабинета

- По уточнению пользователя дизайн кабинета воспроизводит присланный HTML. CSS из `docs/reference/servis-desk-maket.html` перенесён с областью `.portal`. Сохранены Tahoma 11,5 px, исходные градиенты, компактность, верхние полосы, левый блок техники и организации, перетаскиваемый разделитель, счётчики, вкладки, карточки и нижняя строка.
- Новая заявка и карточка открываются в модальных окнах, уведомления — в правой панели. Новые функции черновиков и документов оформлены теми же элементами. В клиентской навигации доступны клиентские разделы по действующей модели доступа.
- Для карточек списка добавлены публичные поля equipment и engineer, отражённые в OpenAPI. После правки пройдены сборка, 126 обычных тестов и браузерный сценарий на учебной базе. MySQL-набор из 12 тестов в этом запуске пропущен. Проверено визуальное соответствие исходнику при ширине 1365 px и форма на мобильном экране 390 px.

## Проверка полного цикла и GitHub

- Добавлен tools/verify-portal-full-cycle.mjs. Он проверяет создание и восстановление черновика, регистрацию, назначение исполнителя, принятие, начало работ, публичный вопрос, ответ клиента, завершение и сохранение результата после обновления страницы в двух отдельных сессиях Chrome.
- Полный браузерный цикл успешно выполнен с учебными данными. По указанию пользователя документы исключены из этой проверки. Браузерная проверка скачивания остаётся незавершённой, подробности в docs/testing.md.
- Подключён origin https://github.com/uzhas76064/service-desk.git по прямому указанию пользователя. При подключении репозиторий был пустым. Основная ветка проекта — master. Учебная БД, data/, .env и исходные данные Access не публикуются.
