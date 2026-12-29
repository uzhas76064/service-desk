-- Наряды ККТ: схема БД v2 (MySQL 8 / MariaDB 10.5+)
-- Учтена реальная структура Access: Услуги (наряды), Работы (виды работ в наряде), ВидыРабот (с коэффициентом).
-- Кодировка utf8mb4, время хранится в UTC (даты визитов — как есть, без часового пояса).

SET NAMES utf8mb4;

-- ---------- Пользователи веб-панели ----------
CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login         VARCHAR(64)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(128) NOT NULL,
  role          ENUM('admin','manager') NOT NULL DEFAULT 'manager',
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Исполнители ----------
-- Из Access заводим записи со status='disabled' (чтобы архив ссылался на людей),
-- живой человек потом привязывается к записи через приглашение в бота (telegram_id заполняется).
CREATE TABLE executors (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  legacy_id       INT UNSIGNED NULL UNIQUE,    -- Исполнители.КодИсполнителя
  full_name       VARCHAR(128) NOT NULL,
  phone           VARCHAR(20)  NULL,
  zone            VARCHAR(64)  NULL,
  telegram_id     BIGINT       NULL UNIQUE,
  telegram_name   VARCHAR(64)  NULL,
  status          ENUM('invited','pending','active','disabled') NOT NULL DEFAULT 'invited',
  invite_token    CHAR(32)     NULL UNIQUE,
  invite_expires  DATETIME     NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_executors_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE users
  ADD COLUMN executor_id INT UNSIGNED NULL,
  ADD CONSTRAINT uq_users_executor UNIQUE (executor_id),
  ADD CONSTRAINT fk_users_executor FOREIGN KEY (executor_id) REFERENCES executors(id);

-- ---------- Клиенты (лёгкий справочник, необязателен для наряда) ----------
CREATE TABLE clients (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  legacy_id           INT UNSIGNED NULL UNIQUE, -- Клиент.КодКлиента из Access
  name                VARCHAR(255) NOT NULL,
  name_norm           VARCHAR(255) NOT NULL,
  inn                 VARCHAR(12)  NULL,
  phone               VARCHAR(20)  NULL,
  contact_name        VARCHAR(128) NULL,
  phone_extra         VARCHAR(20)  NULL,
  note                VARCHAR(500) NULL,
  divizion_client_id  VARCHAR(64)  NULL,
  created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_clients_name_norm (name_norm),
  INDEX ix_clients_phone (phone),
  INDEX ix_clients_inn (inn)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE client_addresses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  address VARCHAR(500) NOT NULL,
  UNIQUE KEY ux_client_address (client_id, address),
  CONSTRAINT fk_client_address_client FOREIGN KEY (client_id) REFERENCES clients(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE kkts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  UNIQUE KEY ux_kkts_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Виды работ (из Access ВидыРабот) ----------
-- coefficient — коэффициент трудоёмкости из Access (для расчёта исполнителей/отчётов).
CREATE TABLE work_types (
  id          SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  legacy_id   INT UNSIGNED NULL UNIQUE,    -- ВидыРабот.КодВидаРабот
  name        VARCHAR(100) NOT NULL UNIQUE,
  coefficient DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  sort        SMALLINT NOT NULL DEFAULT 0,
  active      TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO work_types (name, coefficient, sort) VALUES
  ('Замена ФН',                    1.25, 10),
  ('Замена ФН/Срок Окончания ФН',  1.00, 11),
  ('Замена ФН/Прошивка',           2.00, 12),
  ('Плановое ТО',                  0.33, 20),
  ('Ремонт',                       1.00, 30),
  ('Доработка ККМ',                1.00, 31),
  ('Диагностика',                  0.25, 40),
  ('Диагностика/Доставка',         1.00, 41),
  ('Доставка',                     1.00, 42),
  ('Доставка/Ремонт',              1.75, 43),
  ('Регистрация',                  1.00, 50),
  ('Регистрация/Прошивка',         1.75, 51),
  ('Перерегистрация',              0.50, 52),
  ('Перерегистрация/Прошивка',     1.50, 53),
  ('Снятие с учета',               0.50, 54),
  ('Ввод в эксплуатацию',          1.00, 55),
  ('Прошивка',                     1.00, 60),
  ('Настройка',                    0.50, 61),
  ('Консультация',                 0.33, 70),
  ('Обучение',                     1.00, 71),
  ('Дежурство',                    1.00, 72),
  ('Создание КЭП',                 1.00, 73),
  ('Тех.заключение',               1.00, 80),
  ('Тех. освидетельствование',     0.15, 81);
-- legacy_id проставит скрипт переноса по имени, после повторной выгрузки с КодВидаРабот.

-- ---------- Пакеты импорта ----------
CREATE TABLE import_batches (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  filename    VARCHAR(255) NOT NULL,
  rows_total  INT UNSIGNED NOT NULL DEFAULT 0,
  rows_ok     INT UNSIGNED NOT NULL DEFAULT 0,
  rows_failed INT UNSIGNED NOT NULL DEFAULT 0,
  mapping     JSON NULL,
  errors      JSON NULL,
  created_by  INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_batch_user FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Наряды (Access: Услуги) ----------
-- В Access «Место» — одна строка свободного текста вида «Организация — что сделать — адрес».
-- Для старых записей она кладётся в title как есть; в новых нарядах менеджер/импорт
-- заполняет org_name и address раздельно, а title формируется автоматически.
CREATE TABLE naryads (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,   -- номер наряда
  legacy_id     INT UNSIGNED NULL UNIQUE,                  -- Услуги.КодУслуги

  client_id     INT UNSIGNED NULL,
  title         VARCHAR(500) NOT NULL,                     -- краткая строка (в Access — «Место»)
  org_name      VARCHAR(255) NULL,
  address       VARCHAR(500) NULL,
  contacts_raw  TEXT NULL,                                 -- как в Access: телефоны и имена вперемешку
  contact_name  VARCHAR(128) NULL,
  phone         VARCHAR(20)  NULL,                         -- первый разобранный телефон: +7XXXXXXXXXX
  phone_extra   VARCHAR(200) NULL,

  priority      ENUM('normal','urgent') NOT NULL DEFAULT 'normal',
  description   TEXT NULL,                                 -- в Access — «Заметки»
  is_onsite     TINYINT(1) NOT NULL DEFAULT 0,             -- Access «Выезд»: выезд на объект / удалённо
  in_settlement TINYINT(1) NOT NULL DEFAULT 1,             -- Access «ВРасчет»

  status        ENUM('new','assigned','accepted','in_progress','on_hold','done','cancelled')
                NOT NULL DEFAULT 'new',
  executor_id   INT UNSIGNED NULL,

  planned_date  DATE NULL,                                 -- Access «Дата»
  planned_time  TIME NULL,                                 -- Access «Время» (1899-12-30 = пусто)
  deadline_at   DATETIME NULL,

  kkt_model     VARCHAR(100) NULL,
  kkt_id        INT UNSIGNED NULL,
  kkt_serial    VARCHAR(50)  NULL,

  resolution    TEXT NULL,
  parts         JSON NULL,
  price         DECIMAL(10,2) NULL,
  cancel_reason VARCHAR(255) NULL,
  hold_reason   VARCHAR(255) NULL,

  source        ENUM('manual','import','access','copy') NOT NULL DEFAULT 'manual',
  import_batch_id INT UNSIGNED NULL,
  template_id   INT UNSIGNED NULL,

  version       INT UNSIGNED NOT NULL DEFAULT 1,
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  done_at       DATETIME NULL,

  CONSTRAINT fk_n_client   FOREIGN KEY (client_id)    REFERENCES clients(id),
  CONSTRAINT fk_n_kkt      FOREIGN KEY (kkt_id)       REFERENCES kkts(id),
  CONSTRAINT fk_n_executor FOREIGN KEY (executor_id)  REFERENCES executors(id),
  CONSTRAINT fk_n_batch    FOREIGN KEY (import_batch_id) REFERENCES import_batches(id),
  CONSTRAINT fk_n_user     FOREIGN KEY (created_by)   REFERENCES users(id),

  INDEX ix_n_status_date (status, planned_date),
  INDEX ix_n_executor_status (executor_id, status, planned_date),
  INDEX ix_n_phone (phone),
  INDEX ix_n_done_at (done_at),
  FULLTEXT KEY ft_n_search (title, org_name, address, contacts_raw, description, resolution)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Виды работ в наряде (Access: Работы) ----------
-- В одном наряде может быть несколько работ (например, «Замена ФН» + «Плановое ТО»).
-- coefficient копируется на момент работы, чтобы история не менялась при правке справочника.
CREATE TABLE naryad_work_items (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  naryad_id    INT UNSIGNED NOT NULL,
  work_type_id SMALLINT UNSIGNED NOT NULL,
  qty          SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  coefficient  DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  CONSTRAINT fk_wi_naryad FOREIGN KEY (naryad_id)    REFERENCES naryads(id) ON DELETE CASCADE,
  CONSTRAINT fk_wi_wtype  FOREIGN KEY (work_type_id) REFERENCES work_types(id),
  INDEX ix_wi_naryad (naryad_id),
  INDEX ix_wi_wtype (work_type_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Журнал событий ----------
CREATE TABLE naryad_events (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  naryad_id   INT UNSIGNED NOT NULL,
  actor_type  ENUM('user','executor','system') NOT NULL,
  actor_id    INT UNSIGNED NULL,
  event_type  VARCHAR(32) NOT NULL,
  from_status VARCHAR(16) NULL,
  to_status   VARCHAR(16) NULL,
  changes     JSON NULL,
  comment     TEXT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_e_naryad FOREIGN KEY (naryad_id) REFERENCES naryads(id) ON DELETE CASCADE,
  INDEX ix_e_naryad (naryad_id, created_at),
  INDEX ix_e_naryad_id (naryad_id, id),
  INDEX ix_e_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Фото ----------
CREATE TABLE naryad_photos (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  naryad_id   INT UNSIGNED NOT NULL,
  executor_id INT UNSIGNED NULL,
  file_path   VARCHAR(255) NOT NULL,
  tg_file_id  VARCHAR(255) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_p_naryad FOREIGN KEY (naryad_id) REFERENCES naryads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Шаблоны ----------
CREATE TABLE naryad_templates (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  payload     JSON NOT NULL,               -- виды работ, is_onsite, описание ...
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- Очередь сообщений в Telegram ----------
-- Наряд попадает в очередь не сразу при назначении, а когда planned_date наступает в окне
-- рассылки (по умолчанию за 3 дня): в Access много нарядов-напоминаний на месяцы вперёд.
CREATE TABLE notifications_outbox (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  executor_id INT UNSIGNED NOT NULL,
  naryad_id   INT UNSIGNED NULL,
  kind        VARCHAR(32) NOT NULL,
  text        TEXT NOT NULL,
  status      ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  send_after  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at     DATETIME NULL,
  last_error  VARCHAR(255) NULL,
  dedupe_key  CHAR(64) NULL,
  CONSTRAINT fk_o_executor FOREIGN KEY (executor_id) REFERENCES executors(id),
  INDEX ix_o_pending (status, send_after),
  UNIQUE KEY ux_outbox_dedupe (dedupe_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The external registration key is written in the order creation transaction.
ALTER TABLE naryads ADD COLUMN portal_key CHAR(36) NULL UNIQUE;

CREATE TABLE portal_accounts (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, login VARCHAR(64) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL, profile JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE portal_sessions (
 token CHAR(64) PRIMARY KEY, account_id INT UNSIGNED NOT NULL,
 expires DATETIME NOT NULL, FOREIGN KEY (account_id) REFERENCES portal_accounts(id) ON DELETE CASCADE,
 INDEX (expires)
) ENGINE=InnoDB;

CREATE TABLE portal_requests (
 id CHAR(36) PRIMARY KEY, owner INT UNSIGNED NOT NULL, draft JSON NOT NULL, profile JSON NOT NULL,
 callback TINYINT NOT NULL DEFAULT 0, version INT UNSIGNED NOT NULL DEFAULT 1,
 status ENUM('draft','pending','registered','working','question','done','cancelled') NOT NULL DEFAULT 'draft',
 waiting TINYINT NOT NULL DEFAULT 0, ticket INT UNSIGNED NULL UNIQUE, number VARCHAR(64) NULL,
 deadline DATETIME(3) NULL, completed DATETIME(3) NULL, result TEXT NULL, cursor_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
 created DATETIME(3) NOT NULL, updated DATETIME(3) NOT NULL, last_synced DATETIME(3) NULL,
 FOREIGN KEY (owner) REFERENCES portal_accounts(id), INDEX(owner,updated)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE portal_jobs (
 request_id CHAR(36) PRIMARY KEY, action ENUM('register','poll','cancel') NOT NULL,
 attempts INT UNSIGNED NOT NULL DEFAULT 0, due DATETIME(3) NULL, failure VARCHAR(40) NULL,
 FOREIGN KEY (request_id) REFERENCES portal_requests(id), INDEX(due)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE portal_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_id CHAR(36) NOT NULL,
 kind ENUM('status','question','staff','customer','file') NOT NULL,
 body TEXT NOT NULL, created DATETIME(3) NOT NULL, unread TINYINT NOT NULL,
 FOREIGN KEY (request_id) REFERENCES portal_requests(id), INDEX(request_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE portal_files (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, request_id CHAR(36) NOT NULL,
 name VARCHAR(160) NOT NULL, mime VARCHAR(64) NOT NULL, content MEDIUMBLOB NOT NULL,
 byte_size INT UNSIGNED GENERATED ALWAYS AS (OCTET_LENGTH(content)) STORED,
 FOREIGN KEY (request_id) REFERENCES portal_requests(id), INDEX(request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


ALTER TABLE portal_requests
  ADD COLUMN desk_version INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN desk_status VARCHAR(24) NULL,
  ADD COLUMN engineer VARCHAR(128) NULL;
ALTER TABLE portal_files ADD COLUMN fingerprint CHAR(64) NULL,
  ADD UNIQUE KEY uq_portal_file(request_id, fingerprint);
ALTER TABLE portal_entries ADD COLUMN operation_key CHAR(36) NULL,
  ADD UNIQUE KEY uq_portal_operation(request_id,operation_key);

CREATE TABLE web_push_subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  endpoint_hash BINARY(32) NOT NULL UNIQUE,
  endpoint VARCHAR(2048) NOT NULL,
  p256dh VARCHAR(87) NOT NULL,
  auth_secret VARCHAR(22) NOT NULL,
  INDEX ix_web_push_user (user_id),
  CONSTRAINT fk_web_push_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE web_push_jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT UNSIGNED NOT NULL,
  recipient_id INT UNSIGNED NOT NULL,
  naryad_id INT UNSIGNED NOT NULL,
  kind VARCHAR(24) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  due_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  INDEX ix_web_push_due (due_at, id),
  INDEX ix_web_push_expiry (expires_at),
  CONSTRAINT fk_web_push_subscription FOREIGN KEY (subscription_id)
    REFERENCES web_push_subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE order_notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  naryad_id INT UNSIGNED NOT NULL,
  kind ENUM('new','assigned') NOT NULL,
  read_at DATETIME NULL,
  INDEX ix_order_notifications_user (user_id, id),
  INDEX ix_order_notifications_unread (user_id, read_at),
  CONSTRAINT fk_order_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_notifications_naryad FOREIGN KEY (naryad_id) REFERENCES naryads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
