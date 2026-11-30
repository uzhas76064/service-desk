ALTER TABLE users
  ADD COLUMN executor_id INT UNSIGNED NULL,
  ADD CONSTRAINT uq_users_executor UNIQUE (executor_id),
  ADD CONSTRAINT fk_users_executor FOREIGN KEY (executor_id) REFERENCES executors(id);
