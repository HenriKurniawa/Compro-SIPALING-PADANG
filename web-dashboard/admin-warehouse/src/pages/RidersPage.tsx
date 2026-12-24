import React, { useState } from 'react';
import { useWarehouse } from '../context/WarehouseContext';
import { Button, Card, Input, Modal, Table, StatusBadge } from '../components/ui';
import { CartQrModal } from '../components/CartQrModal';
import { RiderStockModal } from '../components/RiderStockModal';
import type { Column } from '../components/ui';
import type { Rider } from '../types';
import { Package, Pencil, Phone, Plus, QrCode, Search, Users } from 'lucide-react';

export const RidersPage: React.FC = () => {
  const { riders, saveRider } = useWarehouse();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Rider | 'new' | null>(null);
  const [stockOf, setStockOf] = useState<Rider | null>(null);
  const [qrOf, setQrOf] = useState<Rider | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const current = editing === 'new' ? null : editing;

  const open = (target: Rider | 'new') => {
    setError('');
    setEditing(target);
  };

  const run = async (input: Parameters<typeof saveRider>[1]) => {
    setSaving(true);
    setError('');
    try {
      await saveRider(current?.id, input);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data rider');
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const password = String(form.get('password') ?? '');
    void run({
      name: value('name'),
      phone: value('phone'),
      cartId: value('cartId').toUpperCase(),
      ...(password ? { password } : {}),
    });
  };

  const filtered = riders.filter((r) => {
    const q = search.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.gerobak.toLowerCase().includes(q) ||
      r.phone.includes(q)
    );
  });

  const columns: Column<Rider>[] = [
    {
      header: 'ID Rider',
      accessor: 'id',
      render: (r) => <span className="font-extrabold text-[#4A1515]">{r.id}</span>,
    },
    {
      header: 'Nama Rider',
      accessor: 'name',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#FFF5EC] border border-[#F8D7C4] text-[#F47716] font-bold text-xs flex items-center justify-center">
            {r.name.slice(0, 2).toUpperCase()}
          </div>
          <span className="font-bold text-sm text-[#331A15]">{r.name}</span>
        </div>
      ),
    },
    {
      header: 'Gerobak Ditugaskan',
      accessor: 'gerobak',
      render: (r) => (
        <span className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] border border-[#EADBCE] text-xs font-bold text-[#4A1515]">
          {r.gerobak}
        </span>
      ),
    },
    {
      header: 'No. WhatsApp / HP',
      accessor: 'phone',
      render: (r) => (
        <a
          href={`https://wa.me/${r.phone.replace(/[^0-9]/g, '')}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#1E5C16] hover:underline"
        >
          <Phone size={13} /> {r.phone}
        </a>
      ),
    },
    {
      header: 'Status Armada',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setStockOf(r)} aria-label={`Stok ${r.gerobak}`}>
            <Package size={13} /> Stok
          </Button>
          <Button variant="outline" size="sm" onClick={() => setQrOf(r)} aria-label={`QR ${r.gerobak}`}>
            <QrCode size={13} /> QR
          </Button>
          <Button variant="outline" size="sm" onClick={() => open(r)} aria-label={`Ubah ${r.name}`}>
            <Pencil size={13} /> Ubah
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#4A1515]">Rider & Gerobak Binaan</h1>
          <p className="text-xs text-[#7A534B] mt-1">
            Daftar kontak rider dan gerobak binaan gudang yang beroperasi menerima alokasi menu.
          </p>
        </div>
        <Button variant="orange" onClick={() => open('new')}>
          <Plus size={16} /> Daftarkan Rider
        </Button>
      </div>

      {/* Info Notice Card */}
      <div className="p-4 rounded-2xl bg-[#FFF5EC] border border-[#F8D7C4] flex items-center gap-3">
        <Users size={20} className="text-[#F47716] flex-shrink-0" />
        <p className="text-xs text-[#331A15] leading-relaxed">
          <strong className="font-bold text-[#4A1515]">Catatan Distribusi:</strong> Pemantauan radar
          posisi live GPS gerobak di lapangan dikelola langsung oleh unit <strong>Koordinator Lapangan (Korlap)</strong>.
          Halaman ini khusus memuat identitas armada untuk verifikasi alokasi stok dan serah terima setoran.
        </p>
      </div>

      {/* Search Bar */}
      <Card>
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-3 text-[#7A534B]" />
          <input
            type="text"
            placeholder="Cari berdasarkan nama rider, nomor gerobak, atau nomor telepon..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#EADBCE] text-xs font-medium outline-none focus:border-[#F47716]"
          />
        </div>
      </Card>

      {/* Table */}
      <Table
        columns={columns}
        data={filtered}
        keyExtractor={(r) => r.id}
      />

      {stockOf && <RiderStockModal key={stockOf.id} rider={stockOf} onClose={() => setStockOf(null)} />}
      {qrOf && <CartQrModal rider={qrOf} onClose={() => setQrOf(null)} />}

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? 'Ubah Data Rider' : 'Daftarkan Rider'}
        subtitle={current ? current.id : 'Rider masuk memakai nomor WhatsApp dan password ini'}
      >
        <form key={current?.id ?? 'new'} onSubmit={submit} className="flex flex-col gap-4">
          <Input label="Nama lengkap" aria-label="Nama lengkap" name="name" required minLength={3} maxLength={100} defaultValue={current?.name} />
          <Input label="Nomor WhatsApp" aria-label="Nomor WhatsApp" name="phone" type="tel" required placeholder="0812xxxxxxxx" defaultValue={current?.phone} />
          <Input label="ID gerobak" aria-label="ID gerobak" name="cartId" required placeholder="GRB-013" defaultValue={current?.gerobak} />
          <Input
            label={current ? 'Password baru (opsional)' : 'Password awal'}
            aria-label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required={!current}
            helperText={current ? 'Isi hanya kalau rider lupa password. Rider harus masuk ulang.' : 'Minimal 8 karakter. Berikan langsung ke rider.'}
          />
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex justify-between gap-3">
            {current ? (
              <Button
                type="button"
                variant={current.status === 'Nonaktif' ? 'secondary' : 'danger'}
                disabled={saving}
                onClick={() => void run({ active: current.status === 'Nonaktif' })}
              >
                {current.status === 'Nonaktif' ? 'Aktifkan akun' : 'Nonaktifkan akun'}
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" variant="orange" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
