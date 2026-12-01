CREATE TABLE client_addresses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  address VARCHAR(500) NOT NULL,
  UNIQUE KEY ux_client_address (client_id, address),
  CONSTRAINT fk_client_address_client FOREIGN KEY (client_id) REFERENCES clients(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
