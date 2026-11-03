-- Начальный пользователь (пароль: admin123 — сменить после первого входа)
INSERT INTO users (login, password_hash, full_name, role)
VALUES ('admin', '$2b$10$dgl4k6cittCgr0OYBpb5guc4xLFhTLjBP5GCOSF9qxR2YuFx1FJEW', 'Администратор', 'admin')
ON DUPLICATE KEY UPDATE login = login;
