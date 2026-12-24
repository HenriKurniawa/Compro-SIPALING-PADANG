import React, { useState } from 'react';
import { useWarehouse, rupiah } from '../context/WarehouseContext';
import { Card, StatCard, Table, MenuPill, Input, Select, Button } from '../components/ui';
import type { Column } from '../components/ui';
import type { PurchaseReport } from '../types';
import { DollarSign, ShoppingBag, TrendingUp } from 'lucide-react';

// Total dari backend sudah dikurangi hadiah gratis; data contoh dihitung dari menunya.
const totalOf = (p: PurchaseReport) => p.total ?? p.items.reduce((s, i) => s + (i.price || 0) * i.qty, 0);
const localDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
const daysAgo = (n: number) => localDate(new Date(Date.now() - n * 86_400_000));

export const ReportsPage: React.FC = () => {
  const { purchases, riders } = useWarehouse();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [riderId, setRiderId] = useState('');

  const filtered = purchases.filter(
    (p) => (!from || p.date >= from) && (!to || p.date <= to) && (!riderId || p.riderId === riderId)
  );
  const setRange = (start: string, end: string) => {
    setFrom(start);
    setTo(end);
  };

  const totalRevenue = filtered.reduce((sum, p) => sum + totalOf(p), 0);
  const totalCash = filtered.reduce((sum, p) => sum + (p.cash ?? totalOf(p)), 0);
  const totalPortionsSold = filtered.reduce(
    (sum, p) => sum + p.items.reduce((itemSum, i) => itemSum + Number(i.qty || 0), 0),
    0
  );
  const riderCount = new Set(filtered.map((p) => p.riderId)).size;

  const columns: Column<PurchaseReport>[] = [
    {
      header: 'ID Laporan',
      accessor: 'id',
      render: (p) => <span className="font-extrabold text-[#4A1515]">{p.id}</span>,
    },
    {
      header: 'Tanggal Setor',
      accessor: 'date',
      render: (p) => <span className="text-xs text-[#7A534B] font-mono">{p.date}</span>,
    },
    {
      header: 'Rider Bertugas',
      render: (p) => {
        const rider = riders.find((r) => r.id === p.riderId);
        return (
          <div className="flex flex-col">
            <span className="font-extrabold text-xs text-[#331A15]">
              {rider?.name || 'Rider'}
            </span>
            <span className="text-[11px] text-[#F47716] font-semibold">
              {rider?.gerobak || '-'}
            </span>
          </div>
        );
      },
    },
    {
      header: 'Menu Terjual',
      render: (p) => (
        <div className="flex flex-wrap gap-1.5 py-1">
          {p.items.map((item, idx) => (
            <MenuPill key={idx} name={item.menu} qty={`${item.qty} terjual`} />
          ))}
        </div>
      ),
    },
    {
      header: 'Porsi Terjual',
      align: 'right',
      render: (p) => {
        const total = p.items.reduce((s, i) => s + Number(i.qty || 0), 0);
        return <span className="font-extrabold text-xs text-[#331A15]">{total} Porsi</span>;
      },
    },
    {
      header: 'Tunai',
      align: 'right',
      render: (p) => <span className="text-xs font-semibold whitespace-nowrap">{rupiah(p.cash ?? totalOf(p))}</span>,
    },
    {
      header: 'QRIS',
      align: 'right',
      render: (p) => <span className="text-xs font-semibold whitespace-nowrap">{rupiah(p.qris ?? 0)}</span>,
    },
    {
      header: 'Total',
      align: 'right',
      render: (p) => <span className="font-black text-sm text-[#F47716] whitespace-nowrap">{rupiah(totalOf(p))}</span>,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-extrabold text-[#4A1515]">Laporan Setoran & Penjualan</h1>
        <p className="text-xs text-[#7A534B] mt-1">
          Rekapitulasi penjualan makanan padang dan uang setoran yang diterima dari masing-masing rider.
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Total Penjualan"
          value={rupiah(totalRevenue)}
          subtitle={`Setoran tunai ${rupiah(totalCash)}`}
          icon={<DollarSign size={20} />}
          variant="maroon"
        />

        <StatCard
          title="Porsi Makanan Terjual"
          value={`${totalPortionsSold.toLocaleString('id-ID')} Porsi`}
          subtitle="Total porsi laku dibeli konsumen"
          icon={<ShoppingBag size={20} />}
          variant="orange"
        />

        <StatCard
          title="Rata-rata per Gerobak"
          value={rupiah(riderCount > 0 ? Math.round(totalRevenue / riderCount) : 0)}
          subtitle="Dari gerobak yang berjualan"
          icon={<TrendingUp size={20} />}
          variant="default"
        />
      </div>

      {/* Filter */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Dari tanggal" aria-label="Dari tanggal" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Sampai tanggal" aria-label="Sampai tanggal" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          <Select
            label="Rider"
            aria-label="Rider"
            value={riderId}
            onChange={(e) => setRiderId(e.target.value)}
            options={[{ value: '', label: 'Semua rider' }, ...riders.map((r) => ({ value: r.id, label: `${r.name} (${r.gerobak})` }))]}
          />
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <Button variant="secondary" size="sm" onClick={() => setRange(daysAgo(0), daysAgo(0))}>Hari ini</Button>
          <Button variant="secondary" size="sm" onClick={() => setRange(daysAgo(6), daysAgo(0))}>7 hari terakhir</Button>
          <Button variant="secondary" size="sm" onClick={() => setRange(daysAgo(29), daysAgo(0))}>30 hari terakhir</Button>
          <Button variant="ghost" size="sm" onClick={() => { setRange('', ''); setRiderId(''); }}>Hapus filter</Button>
        </div>
      </Card>

      {/* Table */}
      <Table
        columns={columns}
        data={filtered}
        keyExtractor={(p) => p.id}
        emptyMessage="Tidak ada penjualan pada filter ini"
      />
    </div>
  );
};
