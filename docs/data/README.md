# Data Model / ERD

Status: sudah dipakai backend, **belum dicocokkan dengan ERD di SDD** karena dokumennya tidak ada di repo.
Definisi lengkap semua kolom ada di `backend/database/migrations/`.

```mermaid
erDiagram
  branches ||--o{ users : "cabang"
  branches ||--o{ stock_in : ""
  branches ||--o{ stock_allocations : ""
  users ||--o{ stock_in : "mencatat"
  users ||--o{ stock_allocations : "menerima"
  stock_in ||--|{ stock_in_items : ""
  stock_allocations ||--|{ stock_allocation_items : ""
  menu_items ||--o{ stock_in_items : ""
  menu_items ||--o{ stock_allocation_items : ""
  users ||--o{ rider_stock : "gerobak"
  menu_items ||--o{ rider_stock : ""
  users ||--o{ rider_stock_logs : ""
  menu_items ||--o{ rider_stock_logs : ""
  users ||--o{ rider_shifts : "jam kerja"
  users |o--o{ orders : "customer"
  users ||--o{ orders : "rider"
  orders ||--o{ order_items : ""
  menu_items ||--o{ order_items : ""
  orders ||--o| payments : ""
  users ||--o| loyalty_accounts : ""
  users ||--o{ loyalty_ledger : ""
  orders ||--o{ loyalty_ledger : ""
  orders |o--o{ whatsapp_logs : ""
  users ||--o{ push_tokens : "HP"
```

`otp_codes` berdiri sendiri karena nomornya belum tentu punya akun. Posisi GPS hanya ada di Redis, tidak di PostgreSQL.
