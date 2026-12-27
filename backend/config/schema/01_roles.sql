CREATE TABLE IF NOT EXISTS roles (
  id SMALLINT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

INSERT INTO roles (id, name) VALUES
  (1, 'Super Admin'),
  (2, 'Admin'),
  (3, 'User')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
