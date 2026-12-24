import React, { useEffect, useState } from 'react';
import { warehouseApi } from '../api';
import type { Rider, RiderStock } from '../types';
import { Modal } from './ui';

const time = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
});

/** Pasang dengan key = rider.id supaya datanya dimuat ulang tiap ganti rider. */
export const RiderStockModal: React.FC<{ rider: Rider; onClose: () => void }> = ({ rider, onClose }) => {
  const [data, setData] = useState<RiderStock | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    warehouseApi
      .getRiderStock(rider.id)
      .then((d) => active && setData(d))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [rider.id]);

  return (
    <Modal isOpen onClose={onClose} title={`Stok ${rider.gerobak}`} subtitle={rider.name}>
      {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
      {!data && !error && <p className="text-xs text-[#7A534B]">Memuat...</p>}
      {data && (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="text-sm font-bold text-[#4A1515] mb-2">Sisa di gerobak</h3>
            <ul className="grid grid-cols-2 gap-2">
              {data.stock.map((s) => (
                <li key={s.id} className="flex justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF6F0] text-xs text-[#331A15]">
                  <span>{s.name}</span>
                  <strong>{s.stock}</strong>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="text-sm font-bold text-[#4A1515] mb-2">Riwayat perubahan</h3>
            {data.history.length === 0 && <p className="text-xs text-[#7A534B]">Belum ada perubahan stok.</p>}
            <ul className="max-h-72 overflow-y-auto divide-y divide-[#F0E6DE]">
              {data.history.map((h, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5 pr-2 text-xs">
                  <span>
                    <strong className="block text-[#331A15]">{h.menu}</strong>
                    <span className="text-[#7A534B]">
                      {h.reason === 'alokasi' ? `Kiriman gudang ${h.allocationId ?? ''}` : 'Diubah rider'} · {time.format(new Date(h.createdAt))}
                    </span>
                  </span>
                  <span className="whitespace-nowrap font-bold text-[#4A1515]">
                    {h.before} → {h.after}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Modal>
  );
};
