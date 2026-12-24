import React, { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download } from 'lucide-react';
import type { Rider } from '../types';
import { Button, Modal } from './ui';

/** QR dan alamat NFC gerobak: membuka landing page dengan info gerobaknya (UC-32). */
export const CartQrModal: React.FC<{ rider: Rider; onClose: () => void }> = ({ rider, onClose }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState('');
  const url = `${window.location.origin}/?gerobak=${encodeURIComponent(rider.gerobak)}`;

  const download = () => {
    const link = document.createElement('a');
    link.href = canvas.current!.toDataURL('image/png');
    link.download = `QR-${rider.gerobak}.png`;
    link.click();
  };

  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => setMessage('Alamat disalin.'),
      () => setMessage('Gagal menyalin. Salin alamatnya secara manual.')
    );

  return (
    <Modal isOpen onClose={onClose} title={`QR ${rider.gerobak}`} subtitle="Tempel di gerobak, atau tulis alamatnya ke tag NFC">
      <div className="flex flex-col items-center gap-4">
        {/* Dibuat 1024 px supaya tetap tajam saat dicetak */}
        <QRCodeCanvas ref={canvas} value={url} size={1024} marginSize={4} level="M" style={{ width: 220, height: 220 }} />
        <code className="text-xs break-all text-center text-[#331A15]">{url}</code>
        <div className="flex flex-wrap justify-center gap-3">
          <Button variant="outline" onClick={() => void copy()}>
            <Copy size={14} /> Salin alamat
          </Button>
          <Button variant="orange" onClick={download}>
            <Download size={14} /> Unduh QR
          </Button>
        </div>
        <p role="status" className="text-xs text-[#7A534B]">{message}</p>
      </div>
    </Modal>
  );
};
