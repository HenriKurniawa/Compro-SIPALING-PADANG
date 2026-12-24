import React, { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { rupiah, useWarehouse } from '../context/WarehouseContext';
import { Badge, Button, Input, Modal, Table } from '../components/ui';
import type { Column } from '../components/ui';
import type { MenuItem } from '../types';

export const MenusPage: React.FC = () => {
  const { allMenus, saveMenu } = useWarehouse();
  const [editing, setEditing] = useState<MenuItem | 'new' | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const current = editing === 'new' ? null : editing;

  const open = (target: MenuItem | 'new') => {
    setError('');
    setEditing(target);
  };

  const run = async (input: Partial<MenuItem>) => {
    setSaving(true);
    setError('');
    try {
      await saveMenu(current?.id, input);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan menu');
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run({ name: String(form.get('name')).trim(), price: Number(form.get('price')), imageUrl: String(form.get('imageUrl')).trim() || null });
  };

  const columns: Column<MenuItem>[] = [
    { header: 'Nama Menu', render: (m) => <span className="font-bold">{m.name}</span> },
    { header: 'Harga', align: 'right', render: (m) => <span className="font-bold">{rupiah(m.price)}</span> },
    {
      header: 'Status',
      render: (m) => (m.active === false ? <Badge variant="danger">Nonaktif</Badge> : <Badge variant="success">Dijual</Badge>),
    },
    {
      header: 'Aksi',
      align: 'right',
      render: (m) => (
        <Button variant="outline" size="sm" onClick={() => open(m)} aria-label={`Ubah ${m.name}`}>
          <Pencil size={13} /> Ubah
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#4A1515]">Menu & Harga</h1>
          <p className="text-xs text-[#7A534B] mt-1">
            Berlaku untuk semua cabang. Perubahan langsung terlihat di landing page serta aplikasi Rider dan Customer.
          </p>
        </div>
        <Button variant="orange" onClick={() => open('new')}>
          <Plus size={16} /> Tambah Menu
        </Button>
      </div>

      <Table columns={columns} data={allMenus} keyExtractor={(m) => m.id ?? m.name} />

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? 'Ubah Menu' : 'Tambah Menu'}
        subtitle="Pesanan yang sudah dibuat tetap memakai harga lama"
      >
        <form key={current?.id ?? 'new'} onSubmit={submit} className="flex flex-col gap-4">
          <Input label="Nama menu" aria-label="Nama menu" name="name" required maxLength={80} defaultValue={current?.name} />
          <Input label="Harga (Rp)" aria-label="Harga" name="price" type="number" required min={0} max={10000000} step={1} defaultValue={current?.price} />
          <Input
            label="Tautan foto (opsional)"
            aria-label="Tautan foto"
            name="imageUrl"
            type="url"
            placeholder="https://..."
            defaultValue={current?.imageUrl ?? ''}
            helperText="Kosongkan untuk memakai foto bawaan aplikasi"
          />
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex justify-between gap-3">
            {current ? (
              <Button
                type="button"
                variant={current.active === false ? 'secondary' : 'danger'}
                disabled={saving}
                onClick={() => void run({ active: current.active === false })}
              >
                {current.active === false ? 'Jual lagi' : 'Berhenti jual'}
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
