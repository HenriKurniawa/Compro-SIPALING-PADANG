import React, { useState } from 'react';
import { Linking } from 'react-native';
import { AuthLayout } from '../components/AuthLayout';
import { Field, isValidPhone, toPhone62 } from '../components/Field';
import { Button, ErrorBox } from '../components/ui';
import { useSession } from '../context/SessionContext';
import { USE_MOCK, api, errMsg } from '../api';
import { csWhatsApp } from '../utils/support';
import type { ScreenProps } from '../navigation';

const CS_WHATSAPP = csWhatsApp('Halo CS Sipaling, saya lupa password');

type Step = 'phone' | 'otp' | 'password' | 'done';

export default function ForgotPasswordScreen({ navigation }: ScreenProps<'ForgotPassword'>) {
  const { login } = useSession();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  const sendOtp = () =>
    run(async () => {
      await api.requestPasswordReset(toPhone62(phone));
      setCode('');
      setStep('otp');
    });
  const verify = () =>
    run(async () => {
      setToken((await api.verifyPasswordReset(toPhone62(phone), code)).resetToken);
      setStep('password');
    });
  const finish = () =>
    run(async () => {
      await api.completePasswordReset(token, pw);
      setStep('done');
    });

  const titles: Record<Step, [string, string]> = {
    phone: ['Lupa password', 'Kami kirim kode lewat WhatsApp ke nomor yang kamu daftarkan.'],
    otp: ['Masukkan kode OTP', `Kalau +${toPhone62(phone)} terdaftar, kode 6 angka sudah dikirim ke WhatsApp-nya.`],
    password: ['Buat password baru', 'Minimal 8 karakter. Perangkat lain akan keluar otomatis.'],
    done: ['Password sudah diganti', 'Masuk lagi memakai password barumu.'],
  };

  return (
    <AuthLayout title={titles[step][0]} subtitle={titles[step][1]}>
      {error ? <ErrorBox message={error} /> : null}

      {step === 'phone' ? (
        <>
          <Field label="Nomor WhatsApp" prefix="+62" placeholder="812 3456 7890" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <Button title="Kirim kode OTP" variant="dark" size="lg" disabled={!isValidPhone(phone)} loading={loading} onPress={sendOtp} />
        </>
      ) : null}

      {step === 'otp' ? (
        <>
          <Field
            label="Kode OTP"
            placeholder="123456"
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
            hint={USE_MOCK ? 'Mode demo: kodenya 123456' : undefined}
            autoComplete="one-time-code"
          />
          <Button title="Verifikasi" variant="dark" size="lg" disabled={code.length !== 6} loading={loading} onPress={verify} />
          <Button title="Kirim ulang kode" variant="ghost" onPress={sendOtp} disabled={loading} />
        </>
      ) : null}

      {step === 'password' ? (
        <>
          <Field label="Password baru" placeholder="Minimal 8 karakter" secure value={pw} onChangeText={setPw} />
          <Field
            label="Ulangi password"
            placeholder="Ketik ulang password"
            secure
            value={pw2}
            onChangeText={setPw2}
            error={pw2.length > 0 && pw !== pw2 ? 'Password tidak sama.' : undefined}
          />
          <Button title="Simpan password" variant="dark" size="lg" disabled={pw.length < 8 || pw !== pw2} loading={loading} onPress={finish} />
        </>
      ) : null}

      {step === 'done' ? (
        <Button title="Masuk sekarang" variant="dark" size="lg" loading={loading} onPress={() => run(() => login(phone, pw))} />
      ) : (
        <>
          <Button title="Kembali ke halaman masuk" variant="ghost" onPress={() => navigation.goBack()} />
          {CS_WHATSAPP ? (
            <Button
              title="Butuh bantuan? Chat CS"
              icon="message-circle"
              variant="ghost"
              onPress={() => Linking.openURL(CS_WHATSAPP)}
            />
          ) : null}
        </>
      )}
    </AuthLayout>
  );
}
