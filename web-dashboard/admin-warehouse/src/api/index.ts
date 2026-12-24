import { apiClient } from './client';
import { mockApi } from './mockApi';
import type { Admin, MenuItem, StockInBatch, StockOutBatch, Rider, PurchaseReport } from '../types';

export const USE_MOCK = !import.meta.env.VITE_API_URL;

export const warehouseApi = {
  // Login
  async login(username: string, password: string): Promise<{ user: Admin; token: string }> {
    if (USE_MOCK) return mockApi.login(username, password);

    const res = await apiClient<{ user: Admin; token: string }>('/warehouse/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Login gagal');
    return res.data;
  },

  /** Akun dari token yang sedang dipakai (setelah login lewat landing page). */
  async getMe(): Promise<Admin> {
    const res = await apiClient<{ role: string; user: Admin }>('/auth/me');
    if (!res.success || !res.data) throw new Error(res.message || 'Sesi berakhir, silakan masuk lagi');
    if (res.data.role !== 'warehouse') throw new Error('Akun ini bukan akun Admin Warehouse');
    return res.data.user;
  },

  async logout(): Promise<void> {
    await apiClient('/auth/logout', { method: 'POST' });
  },

  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    const res = await apiClient('/users/me/password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword, newPassword }),
    });
    if (!res.success) throw new Error(res.message || 'Gagal mengubah password');
  },

  async getMenus(): Promise<MenuItem[]> {
    const res = await apiClient<MenuItem[]>('/public/menu');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat menu');
    return res.data;
  },

  // Stock In
  async getStockIns(): Promise<StockInBatch[]> {
    if (USE_MOCK) return mockApi.getStockIns();

    const res = await apiClient<StockInBatch[]>('/warehouse/stock-in');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat stok masuk');
    return res.data;
  },

  async addStockIn(batch: Omit<StockInBatch, 'id'>): Promise<StockInBatch> {
    if (USE_MOCK) return mockApi.addStockIn(batch);

    const res = await apiClient<StockInBatch>('/warehouse/stock-in', {
      method: 'POST',
      body: JSON.stringify(batch),
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal menyimpan stok masuk');
    return res.data;
  },

  async deleteStockIn(id: string): Promise<void> {
    const res = await apiClient(`/warehouse/stock-in/${id}`, { method: 'DELETE' });
    if (!res.success) throw new Error(res.message || 'Gagal menghapus stok masuk');
  },

  // Stock Out
  async getStockOuts(): Promise<StockOutBatch[]> {
    if (USE_MOCK) return mockApi.getStockOuts();

    const res = await apiClient<StockOutBatch[]>('/warehouse/stock-out');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat stok keluar');
    return res.data;
  },

  async addStockOut(batch: Omit<StockOutBatch, 'id'>): Promise<StockOutBatch> {
    if (USE_MOCK) return mockApi.addStockOut(batch);

    const res = await apiClient<StockOutBatch>('/warehouse/stock-out', {
      method: 'POST',
      body: JSON.stringify(batch),
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal menyimpan alokasi stok');
    return res.data;
  },

  /** Hanya alokasi yang belum dikonfirmasi rider yang bisa dibatalkan. */
  async deleteStockOut(id: string): Promise<void> {
    const res = await apiClient(`/warehouse/stock-out/${id}`, { method: 'DELETE' });
    if (!res.success) throw new Error(res.message || 'Gagal membatalkan alokasi');
  },

  // Inventory
  async getInventory(): Promise<Record<string, number>> {
    if (USE_MOCK) return mockApi.getInventory();

    const res = await apiClient<Record<string, number>>('/warehouse/inventory');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat sisa stok riil');
    return res.data;
  },

  // Riders
  async getRiders(): Promise<Rider[]> {
    if (USE_MOCK) return mockApi.getRiders();

    const res = await apiClient<Rider[]>('/warehouse/riders');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat daftar rider');
    return res.data;
  },

  // Reports
  async getReports(): Promise<PurchaseReport[]> {
    if (USE_MOCK) return mockApi.getReports();

    const res = await apiClient<PurchaseReport[]>('/warehouse/reports');
    if (!res.success || !res.data) throw new Error(res.message || 'Gagal memuat laporan setoran');
    return res.data;
  },
};

export * from './client';
export * from './mockApi';
