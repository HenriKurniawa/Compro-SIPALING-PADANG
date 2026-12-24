export interface Admin {
  id: string;
  name: string;
  warehouse: 'Kertajaya' | 'Darmo' | string;
  activated: boolean;
  username: string;
  password?: string;
  phone?: string;
  role?: string;
}

export interface MenuItem {
  id?: string;
  name: string;
  price: number;
  imageUrl?: string | null;
  active?: boolean;
}

export interface RiderInput {
  name: string;
  phone: string;
  cartId: string;
  username?: string;
  /** Wajib saat mendaftarkan. Saat mengubah, hanya diisi untuk reset password. */
  password?: string;
  active?: boolean;
}

export interface StockInItem {
  menu: string;
  qty: number;
  note?: string;
}

export interface StockInBatch {
  id: string;
  date: string;
  time: string;
  by: string;
  items: StockInItem[];
}

export interface StockOutItem {
  menu: string;
  qty: number;
}

export interface StockOutBatch {
  id: string;
  date: string;
  riderId: string;
  gerobak: string;
  status: 'Berjalan' | 'Selesai' | 'Menunggu' | 'Ditolak';
  items: StockOutItem[];
}

export interface Rider {
  id: string;
  name: string;
  gerobak: string;
  phone: string;
  status: 'Aktif' | 'Nonaktif' | 'Keliling' | 'Selesai';
}

/** Isi gerobak saat ini dan perubahan terakhirnya (UC-10). */
export interface RiderStock {
  stock: { id: string; name: string; stock: number }[];
  history: {
    menu: string;
    before: number;
    after: number;
    /** alokasi = kiriman dikonfirmasi rider, koreksi = rider mengubah sisa stok */
    reason: 'alokasi' | 'koreksi';
    allocationId: string | null;
    createdAt: string;
  }[];
}

export interface PurchaseItem {
  menu: string;
  qty: number;
  price: number;
}

export interface PurchaseReport {
  id: string;
  riderId: string;
  date: string;
  items: PurchaseItem[];
  /** Diisi backend. Data contoh hanya punya items. */
  discount?: number;
  cash?: number;
  qris?: number;
  total?: number;
}
