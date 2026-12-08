CREATE TYPE user_role AS ENUM (
    'CUSTOMER',
    'ADMIN'
);

CREATE TABLE IF NOT EXISTS users (
  id            uuid        PRIMARY KEY,
  name          text        NOT NULL CHECK (btrim(name) <> ''),
  email         text        NOT NULL CHECK (length(email) <= 255 AND email = lower(email)),
  role          user_role   NOT NULL DEFAULT 'CUSTOMER',
  password_hash text        NOT NULL,                         -- argon2id; o salt vai embutido
  phone         text        CHECK (phone ~ '^[0-9]{10,13}$'), -- só dígitos (VO Phone)
  created_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL,
  CONSTRAINT users_email_key UNIQUE (email)
);

---- create above / drop below ----

DROP TABLE IF EXISTS users;

DROP TYPE IF EXISTS user_role;
