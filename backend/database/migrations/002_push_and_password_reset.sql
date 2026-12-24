-- Kode OTP sekarang dipakai untuk pendaftaran dan lupa password.
ALTER TABLE otp_codes ADD COLUMN purpose text NOT NULL DEFAULT 'register' CHECK (purpose IN ('register', 'reset'));
ALTER TABLE otp_codes DROP CONSTRAINT otp_codes_pkey;
ALTER TABLE otp_codes ADD PRIMARY KEY (phone, purpose);

-- Alamat notifikasi HP (Expo Push). Satu HP hanya milik akun yang terakhir login.
CREATE TABLE push_tokens (
  token       text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON push_tokens (user_id);
