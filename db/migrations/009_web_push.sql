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
  CONSTRAINT fk_web_push_subscription FOREIGN KEY (subscription_id)
    REFERENCES web_push_subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
