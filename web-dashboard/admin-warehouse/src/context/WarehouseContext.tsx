import React, { createContext, useCallback, useContext, useState, useEffect, useMemo } from 'react';
import { USE_MOCK, warehouseApi } from '../api';
import { SESSION_EXPIRED, TOKEN_KEY } from '../api/client';
import { handoffToken } from '../api/handoff';
import type { Admin, MenuItem, Rider, StockInBatch, StockOutBatch, PurchaseReport, RiderInput } from '../types';
import { ADMINS, MENUS, RIDERS, STOCK_IN, STOCK_OUT, PURCHASES } from '../data/mockData';

export const rupiah = (n: number) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

interface WarehouseContextType {
  user: Admin | null;
  accounts: Admin[];
  /** Pesan bila data dari server gagal dimuat */
  loadError: string;
  login: (u: string, p: string) => Promise<boolean>;
  logout: () => void;
  activate: (data: { adminId: string; username: string; password: string }) => void;
  updatePassword: (oldPwd: string, newPwd: string) => Promise<{ success: boolean; message?: string }>;
  stockIns: StockInBatch[];
  stockOuts: StockOutBatch[];
  riders: Rider[];
  /** Menu yang aktif */
  menus: MenuItem[];
  /** Semua menu, termasuk yang nonaktif */
  allMenus: MenuItem[];
  purchases: PurchaseReport[];
  warehouseStock: Record<string, number>;
  saveMenu: (id: string | undefined, input: Partial<MenuItem>) => Promise<void>;
  saveRider: (id: string | undefined, input: Partial<RiderInput>) => Promise<void>;
  addStockIn: (batch: Omit<StockInBatch, 'id'>) => Promise<StockInBatch>;
  deleteStockIn: (id: string) => Promise<void>;
  addStockOut: (batch: Omit<StockOutBatch, 'id'>) => Promise<StockOutBatch>;
  deleteStockOut: (id: string) => Promise<void>;
}

const WarehouseContext = createContext<WarehouseContextType | null>(null);

export const WarehouseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Accounts
  const [accounts, setAccounts] = useState<Admin[]>(() => {
    try {
      const saved = localStorage.getItem('sipaling_warehouse_accounts');
      return saved ? JSON.parse(saved) : ADMINS;
    } catch {
      return ADMINS;
    }
  });

  // Current logged-in user
  const [user, setUser] = useState<Admin | null>(() => {
    try {
      const saved = localStorage.getItem('sipaling_admin');
      // Mode backend: tanpa token harus login ulang (FR-WEB-05)
      return saved && (USE_MOCK || localStorage.getItem(TOKEN_KEY)) ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Stock In
  const [stockIns, setStockIns] = useState<StockInBatch[]>(() => {
    if (!USE_MOCK) return [];
    try {
      const saved = localStorage.getItem('sipaling_stock_ins');
      return saved ? JSON.parse(saved) : STOCK_IN;
    } catch {
      return STOCK_IN;
    }
  });

  // Stock Out
  const [stockOuts, setStockOuts] = useState<StockOutBatch[]>(() => {
    if (!USE_MOCK) return [];
    try {
      const saved = localStorage.getItem('sipaling_stock_outs');
      return saved ? JSON.parse(saved) : STOCK_OUT;
    } catch {
      return STOCK_OUT;
    }
  });

  const [riders, setRiders] = useState<Rider[]>(USE_MOCK ? RIDERS : []);
  const [allMenus, setAllMenus] = useState<MenuItem[]>(
    USE_MOCK ? MENUS.map((m) => ({ ...m, id: m.name, active: true })) : []
  );
  const menus = useMemo(() => allMenus.filter((m) => m.active !== false), [allMenus]);
  const [purchases, setPurchases] = useState<PurchaseReport[]>(USE_MOCK ? PURCHASES : []);
  const [serverStock, setServerStock] = useState<Record<string, number>>({});
  const [loadError, setLoadError] = useState('');
  // Data server harus siap dulu karena form stok membaca menu & rider saat pertama tampil
  const [ready, setReady] = useState(USE_MOCK);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  /** Mode backend: ambil semua data gudang dari server. */
  const refresh = useCallback(async () => {
    try {
      const [nextMenus, nextRiders, nextIns, nextOuts, nextStock, nextReports] = await Promise.all([
        warehouseApi.getAllMenus(),
        warehouseApi.getRiders(),
        warehouseApi.getStockIns(),
        warehouseApi.getStockOuts(),
        warehouseApi.getInventory(),
        warehouseApi.getReports(),
      ]);
      setAllMenus(nextMenus);
      setRiders(nextRiders);
      setStockIns(nextIns);
      setStockOuts(nextOuts);
      setServerStock(nextStock);
      setPurchases(nextReports);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Gagal memuat data gudang');
    }
  }, []);

  // Mode backend: pulihkan sesi (dari landing page atau login sebelumnya) lalu muat data
  useEffect(() => {
    if (USE_MOCK) return;
    const onExpired = () => clearSession();
    window.addEventListener(SESSION_EXPIRED, onExpired);
    if (handoffToken) localStorage.setItem(TOKEN_KEY, handoffToken);
    (async () => {
      if (localStorage.getItem(TOKEN_KEY)) {
        try {
          const me = await warehouseApi.getMe();
          await refresh();
          setUser(me);
        } catch {
          clearSession();
        }
      }
      setReady(true);
    })();
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, [clearSession, refresh]);

  // Sync state changes to localStorage
  useEffect(() => {
    if (user) {
      localStorage.setItem('sipaling_admin', JSON.stringify(user));
    } else {
      localStorage.removeItem('sipaling_admin');
    }
  }, [user]);

  useEffect(() => {
    if (!USE_MOCK) return;
    localStorage.setItem('sipaling_warehouse_accounts', JSON.stringify(accounts));
  }, [accounts]);

  useEffect(() => {
    if (!USE_MOCK) return;
    localStorage.setItem('sipaling_stock_ins', JSON.stringify(stockIns));
  }, [stockIns]);

  useEffect(() => {
    if (!USE_MOCK) return;
    localStorage.setItem('sipaling_stock_outs', JSON.stringify(stockOuts));
  }, [stockOuts]);

  // Auth actions
  const login = async (u: string, p: string): Promise<boolean> => {
    if (!USE_MOCK) {
      const { user: admin, token } = await warehouseApi.login(u, p);
      localStorage.setItem(TOKEN_KEY, token);
      await refresh();
      setUser(admin);
      return true;
    }
    const acc = accounts.find(
      (a) => a.activated && a.username.toLowerCase() === u.trim().toLowerCase() && a.password === p
    );
    if (!acc) return false;
    setUser(acc);
    return true;
  };

  const logout = () => {
    if (!USE_MOCK) void warehouseApi.logout();
    clearSession();
  };

  const activate = ({ adminId, username, password }: { adminId: string; username: string; password: string }) => {
    const updated = accounts.map((a) => (a.id === adminId ? { ...a, activated: true, username, password } : a));
    setAccounts(updated);
    const target = updated.find((a) => a.id === adminId);
    if (target) {
      setUser(target);
    }
  };

  const updatePassword = async (oldPwd: string, newPwd: string) => {
    if (!user) return { success: false, message: 'Tidak ada sesi aktif' };
    if (!USE_MOCK) {
      try {
        await warehouseApi.changePassword(oldPwd, newPwd);
        return { success: true };
      } catch (e) {
        return { success: false, message: (e as Error).message };
      }
    }
    if (user.password && user.password !== oldPwd) {
      return { success: false, message: 'Password lama salah' };
    }
    const updatedUser = { ...user, password: newPwd };
    setUser(updatedUser);
    setAccounts((prev) => prev.map((a) => (a.id === user.id ? updatedUser : a)));
    return { success: true };
  };

  const saveMenu = async (id: string | undefined, input: Partial<MenuItem>) => {
    if (!USE_MOCK) {
      await warehouseApi.saveMenu(id, input);
      return refresh();
    }
    setAllMenus((prev) =>
      id
        ? prev.map((m) => (m.id === id ? { ...m, ...input } : m))
        : [...prev, { id: input.name, name: input.name ?? '', price: input.price ?? 0, active: true }]
    );
  };

  const saveRider = async (id: string | undefined, input: Partial<RiderInput>) => {
    if (!USE_MOCK) {
      await warehouseApi.saveRider(id, input);
      return refresh();
    }
    setRiders((prev) => {
      const old = prev.find((r) => r.id === id);
      const next: Rider = {
        id: old?.id ?? `RDR-${Date.now().toString().slice(-6)}`,
        name: input.name ?? old?.name ?? '',
        gerobak: input.cartId ?? old?.gerobak ?? '',
        phone: input.phone ?? old?.phone ?? '',
        status: input.active === undefined ? old?.status ?? 'Aktif' : input.active ? 'Aktif' : 'Nonaktif',
      };
      return old ? prev.map((r) => (r.id === id ? next : r)) : [...prev, next];
    });
  };

  // Stock In Actions
  const addStockIn = async (batch: Omit<StockInBatch, 'id'>): Promise<StockInBatch> => {
    if (!USE_MOCK) {
      const saved = await warehouseApi.addStockIn(batch);
      await refresh();
      return saved;
    }
    const newBatch: StockInBatch = {
      ...batch,
      id: `IN-${Date.now().toString().slice(-6)}`,
    };
    setStockIns((prev) => [newBatch, ...prev]);
    return newBatch;
  };

  const deleteStockIn = async (id: string) => {
    if (!USE_MOCK) {
      await warehouseApi.deleteStockIn(id);
      return refresh();
    }
    setStockIns((prev) => prev.filter((b) => b.id !== id));
  };

  // Stock Out Actions
  const addStockOut = async (batch: Omit<StockOutBatch, 'id'>): Promise<StockOutBatch> => {
    if (!USE_MOCK) {
      const saved = await warehouseApi.addStockOut(batch);
      await refresh();
      return saved;
    }
    const newBatch: StockOutBatch = {
      ...batch,
      id: `OUT-${Date.now().toString().slice(-6)}`,
    };
    setStockOuts((prev) => [newBatch, ...prev]);
    return newBatch;
  };

  const deleteStockOut = async (id: string) => {
    if (!USE_MOCK) {
      await warehouseApi.deleteStockOut(id);
      return refresh();
    }
    setStockOuts((prev) => prev.filter((b) => b.id !== id));
  };

  // Remaining real stock in warehouse (total in - total out)
  const warehouseStock = useMemo(() => {
    if (!USE_MOCK) return serverStock;
    const stock: Record<string, number> = {};
    menus.forEach((m) => {
      stock[m.name] = 0;
    });

    stockIns.forEach((batch) => {
      batch.items.forEach((item) => {
        stock[item.menu] = (stock[item.menu] || 0) + Number(item.qty || 0);
      });
    });

    stockOuts.forEach((batch) => {
      batch.items.forEach((item) => {
        stock[item.menu] = (stock[item.menu] || 0) - Number(item.qty || 0);
      });
    });

    return stock;
  }, [menus, stockIns, stockOuts, serverStock]);

  if (!ready) return null;

  return (
    <WarehouseContext.Provider
      value={{
        user,
        accounts,
        loadError,
        login,
        logout,
        activate,
        updatePassword,
        stockIns,
        stockOuts,
        riders,
        menus,
        allMenus,
        purchases,
        warehouseStock,
        saveMenu,
        saveRider,
        addStockIn,
        deleteStockIn,
        addStockOut,
        deleteStockOut,
      }}
    >
      {children}
    </WarehouseContext.Provider>
  );
};

export const useWarehouse = () => {
  const context = useContext(WarehouseContext);
  if (!context) {
    throw new Error('useWarehouse must be used within a WarehouseProvider');
  }
  return context;
};
