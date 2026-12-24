-- Skema awal SiPaling NasPad (README bab 10).
-- Uang disimpan sebagai integer Rupiah. Posisi GPS TIDAK disimpan di sini, tetapi di Redis (SDD M06).

CREATE SEQUENCE customer_seq;
CREATE SEQUENCE rider_seq;
CREATE SEQUENCE warehouse_seq;
CREATE SEQUENCE korlap_seq;
CREATE SEQUENCE order_seq;
CREATE SEQUENCE offline_order_seq;
CREATE SEQUENCE stock_in_seq;
CREATE SEQUENCE allocation_seq;

CREATE TABLE branches (
  id   serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE users (
  id            text PRIMARY KEY,                 -- CUS-0001, RDR-0001, ADM-0001, KRL-0001
  role          text NOT NULL CHECK (role IN ('customer', 'rider', 'warehouse', 'korlap')),
  name          text NOT NULL,
  phone         text,                             -- format 62812xxxx
  email         text,
  username      text,
  password_hash text NOT NULL,
  branch_id     integer REFERENCES branches (id), -- wajib untuk selain customer
  cart_id       text,                             -- khusus rider, mis. GRB-012 (isi tag NFC/QR)
  active        boolean NOT NULL DEFAULT true,
  token_version integer NOT NULL DEFAULT 0,       -- dinaikkan saat password berubah, token lama jadi tidak berlaku
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,                      -- akun dihapus: data pribadi dikosongkan (UU PDP)
  CHECK (role = 'customer' OR branch_id IS NOT NULL),
  CHECK (role <> 'rider' OR cart_id IS NOT NULL)
);
CREATE UNIQUE INDEX users_role_phone_key ON users (role, phone) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX users_username_key ON users (lower(username)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX users_cart_key ON users (upper(cart_id)) WHERE deleted_at IS NULL;

CREATE TABLE menu_items (
  id         text PRIMARY KEY,                    -- slug, mis. "rendang" (dipakai aplikasi untuk foto lokal)
  name       text NOT NULL,
  price      integer NOT NULL CHECK (price >= 0),
  image_url  text,
  active     boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX menu_items_name_key ON menu_items (lower(name));

-- Stok gudang per cabang = total stock_in_items - total stock_allocation_items yang tidak dibatalkan.
CREATE TABLE stock_in (
  id          text PRIMARY KEY,
  branch_id   integer NOT NULL REFERENCES branches (id),
  recorded_by text NOT NULL REFERENCES users (id),
  received_at timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_in_branch_idx ON stock_in (branch_id, received_at DESC);

CREATE TABLE stock_in_items (
  stock_in_id text NOT NULL REFERENCES stock_in (id) ON DELETE CASCADE,
  menu_id     text NOT NULL REFERENCES menu_items (id),
  qty         integer NOT NULL CHECK (qty > 0),
  note        text,
  PRIMARY KEY (stock_in_id, menu_id)
);

CREATE TABLE stock_allocations (
  id             text PRIMARY KEY,
  branch_id      integer NOT NULL REFERENCES branches (id),
  rider_id       text NOT NULL REFERENCES users (id),
  allocated_by   text NOT NULL REFERENCES users (id),
  status         text NOT NULL DEFAULT 'menunggu' CHECK (status IN ('menunggu', 'dikonfirmasi', 'dibatalkan')),
  allocated_date date NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  confirmed_at   timestamptz
);
CREATE INDEX stock_allocations_branch_idx ON stock_allocations (branch_id, created_at DESC);
CREATE INDEX stock_allocations_rider_idx ON stock_allocations (rider_id, created_at DESC);

CREATE TABLE stock_allocation_items (
  allocation_id text NOT NULL REFERENCES stock_allocations (id) ON DELETE CASCADE,
  menu_id       text NOT NULL REFERENCES menu_items (id),
  qty           integer NOT NULL CHECK (qty > 0),
  PRIMARY KEY (allocation_id, menu_id)
);

CREATE TABLE rider_stock (
  rider_id   text NOT NULL REFERENCES users (id),
  menu_id    text NOT NULL REFERENCES menu_items (id),
  stock      integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rider_id, menu_id)
);

CREATE TABLE rider_stock_logs (
  id            bigserial PRIMARY KEY,
  rider_id      text NOT NULL REFERENCES users (id),
  menu_id       text NOT NULL REFERENCES menu_items (id),
  stock_before  integer NOT NULL,
  stock_after   integer NOT NULL,
  reason        text NOT NULL CHECK (reason IN ('alokasi', 'koreksi')),
  allocation_id text REFERENCES stock_allocations (id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rider_stock_logs_rider_idx ON rider_stock_logs (rider_id, created_at DESC);

CREATE TABLE rider_shifts (
  id         bigserial PRIMARY KEY,
  rider_id   text NOT NULL REFERENCES users (id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz
);
CREATE UNIQUE INDEX rider_shifts_open_key ON rider_shifts (rider_id) WHERE ended_at IS NULL;
CREATE INDEX rider_shifts_rider_idx ON rider_shifts (rider_id, started_at DESC);

CREATE TABLE orders (
  id            text PRIMARY KEY,                 -- ORD-0231 (online) / TRX-0412 (offline)
  channel       text NOT NULL CHECK (channel IN ('online', 'offline')),
  customer_id   text REFERENCES users (id),       -- NULL: pesanan offline tanpa member
  rider_id      text NOT NULL REFERENCES users (id),
  type          text CHECK (type IN ('pickup', 'antar')),
  status        text NOT NULL CHECK (status IN (
                  'menunggu_rider', 'menunggu_menu', 'menunggu_bayar', 'verifikasi',
                  'diproses', 'diantar', 'selesai', 'ditolak', 'dibatalkan', 'kedaluwarsa')),
  address       text,
  note          text,
  lat           double precision,
  lng           double precision,
  distance_km   double precision,
  reject_reason text,
  subtotal      integer NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount      integer NOT NULL DEFAULT 0 CHECK (discount >= 0 AND discount <= subtotal),
  total         integer GENERATED ALWAYS AS (subtotal - discount) STORED,
  reward_menu_id text REFERENCES menu_items (id), -- item gratis dari reward (UC-31)
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  CHECK (channel = 'offline' OR (customer_id IS NOT NULL AND type IS NOT NULL)),
  CHECK ((status = 'selesai') = (completed_at IS NOT NULL))
);
-- Satu pesanan aktif per customer, dijaga database supaya aman dari klik ganda.
CREATE UNIQUE INDEX orders_one_active_key ON orders (customer_id)
  WHERE channel = 'online' AND status IN ('menunggu_rider', 'menunggu_menu', 'menunggu_bayar', 'verifikasi', 'diproses', 'diantar');
CREATE INDEX orders_customer_idx ON orders (customer_id, created_at DESC);
CREATE INDEX orders_rider_status_idx ON orders (rider_id, status);
CREATE INDEX orders_rider_completed_idx ON orders (rider_id, completed_at DESC) WHERE status = 'selesai';

CREATE TABLE order_items (
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  menu_id  text NOT NULL REFERENCES menu_items (id),
  name     text NOT NULL,                         -- nama & harga disalin supaya riwayat tidak berubah
  price    integer NOT NULL CHECK (price >= 0),
  qty      integer NOT NULL CHECK (qty > 0),
  PRIMARY KEY (order_id, menu_id)
);

CREATE TABLE payments (
  order_id      text PRIMARY KEY REFERENCES orders (id) ON DELETE CASCADE,
  method        text NOT NULL CHECK (method IN ('qris', 'tunai')),
  amount        integer NOT NULL CHECK (amount >= 0),
  cash_received integer,
  verified_by   text REFERENCES users (id),       -- rider yang memverifikasi (UC-20)
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loyalty_accounts (
  customer_id     text PRIMARY KEY REFERENCES users (id),
  completed_count integer NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  rewards_used    integer NOT NULL DEFAULT 0 CHECK (rewards_used >= 0),
  CHECK (rewards_used * 10 <= completed_count)    -- reward tidak bisa dipakai melebihi haknya
);

CREATE TABLE loyalty_ledger (
  id          bigserial PRIMARY KEY,
  customer_id text NOT NULL REFERENCES users (id),
  order_id    text NOT NULL REFERENCES orders (id),
  type        text NOT NULL CHECK (type IN ('transaksi', 'reward_dipakai', 'reward_dikembalikan')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, type)                         -- satu transaksi hanya dihitung satu kali
);

CREATE TABLE otp_codes (
  phone      text PRIMARY KEY,
  name       text NOT NULL,
  code_hash  text NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);

CREATE TABLE whatsapp_logs (
  id            bigserial PRIMARY KEY,
  direction     text NOT NULL CHECK (direction IN ('masuk', 'keluar')),
  phone         text NOT NULL,
  kind          text NOT NULL,                    -- otp | chatbot
  content       text,                             -- kode OTP tidak pernah dicatat
  wa_message_id text UNIQUE,                      -- mencegah webhook yang sama diproses dua kali
  order_id      text REFERENCES orders (id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_logs_phone_idx ON whatsapp_logs (phone, created_at DESC);

INSERT INTO branches (name) VALUES ('Kertajaya'), ('Darmo');
