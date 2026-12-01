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
 FOREIGN KEY (request_id) REFERENCES portal_requests(id), INDEX(request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
