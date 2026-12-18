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
