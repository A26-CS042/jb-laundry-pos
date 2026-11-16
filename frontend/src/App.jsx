import React, { useState, useEffect } from 'react';
import apiClient from './lib/axios';
import { Button } from './components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Input } from './components/ui/input';
import { 
  Sparkles, 
  Server, 
  Database, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Send, 
  ArrowRight,
  ShieldCheck
} from 'lucide-react';

export default function App() {
  const [gatewayStatus, setGatewayStatus] = useState({
    loading: true,
    online: false,
    data: null,
    error: null,
  });

  const [chatInput, setChatInput] = useState('Halo kak, mau laundry kiloan komplit 5 kg alamat Jl. Anggrek No 12 ya, tolong jemput');
  const [parsingLoading, setParsingLoading] = useState(false);
  const [parsingResult, setParsingResult] = useState(null);

  // Periksa koneksi ke Express Backend Gateway saat pertama kali dimuat
  useEffect(() => {
    async function checkHealth() {
      try {
        const res = await apiClient.get('/health');
        setGatewayStatus({
          loading: false,
          online: true,
          data: res.data,
          error: null,
        });
      } catch (err) {
        setGatewayStatus({
          loading: false,
          online: false,
          data: null,
          error: err.message || 'Gagal menghubungi Backend Gateway',
        });
      }
    }
    checkHealth();
  }, []);

  // Tes pemanggilan WhatsApp Parser via Express Backend Gateway (Bukan direct FastAPI)
  const handleTestParser = async () => {
    if (!chatInput.trim()) return;
    setParsingLoading(true);
    setParsingResult(null);

    try {
      const response = await apiClient.post('/ai/parse-whatsapp', {
        raw_chat_text: chatInput,
      });
      setParsingResult({
        status: response.status,
        message: response.message,
        data: response.data,
        meta: response.meta,
      });
    } catch (err) {
      setParsingResult({
        status: 'error',
        message: err.message || 'Gagal memproses pesan',
        errors: err.errors,
      });
    } finally {
      setParsingLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
              JB
            </div>
            <div>
              <h1 className="font-bold text-slate-900 leading-tight">JB Laundry POS & Rekap Kas</h1>
              <p className="text-xs text-slate-500">Capstone A26-CS042 • Full-Stack Gateway Architecture</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {gatewayStatus.loading ? (
              <Badge variant="warning">Memeriksa Gateway...</Badge>
            ) : gatewayStatus.online ? (
              <Badge variant="success" className="gap-1.5 py-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Backend Gateway Aktif (:5000)
              </Badge>
            ) : (
              <Badge variant="danger" className="gap-1.5 py-1">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                Gateway Offline
              </Badge>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-8 flex-1 w-full space-y-6">
        {/* Banner Arsitektur Decoupled */}
        <div className="bg-gradient-to-r from-sky-600 to-indigo-700 rounded-2xl p-6 text-white shadow-md">
          <div className="flex items-start justify-between">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 text-xs font-medium backdrop-blur-sm">
                <ShieldCheck className="w-3.5 h-3.5" />
                Backend Gateway Pattern Verified
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                Pondasi Repositori Decoupled & Database PostgreSQL
              </h2>
              <p className="text-sky-100 text-sm leading-relaxed">
                Tiket Linear <strong>CS042-6</strong> telah mengimplementasikan arsitektur modular terpisah antara Frontend (React Vite + Tailwind) dan Backend (Express.js + Prisma ORM). Seluruh komunikasi ke model AI & DS disalurkan eksklusif melalui Express Gateway.
              </p>
            </div>
          </div>
        </div>

        {/* Status Arsitektur 3 Komponen */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-semibold">Frontend Klien</CardTitle>
              <Server className="w-4 h-4 text-sky-600" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold text-slate-800">React + Vite</div>
              <p className="text-xs text-slate-500 mt-1">Tailwind CSS & UI Modern Components</p>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> Axios Gateway Configured
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-semibold">Backend Gateway</CardTitle>
              <Server className="w-4 h-4 text-indigo-600" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold text-slate-800">Express.js API v1</div>
              <p className="text-xs text-slate-500 mt-1">Joi Validation & Server-to-Server Axios</p>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> Strict /api/v1 Conventions
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-semibold">Database Relasional</CardTitle>
              <Database className="w-4 h-4 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <div className="text-xl font-bold text-slate-800">PostgreSQL + Prisma</div>
              <p className="text-xs text-slate-500 mt-1">5 Tabel Utama + Riwayat Log Gen AI</p>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> ERD & Seed Data Ready
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Demo Interaktif AI WhatsApp Parser melalui Backend Gateway */}
        <Card className="border-sky-100 shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-sky-600" />
                  Uji Coba WhatsApp AI Parser via Backend Gateway
                </CardTitle>
                <CardDescription>
                  Permintaan di bawah dikirimkan dari Frontend ke <code className="bg-slate-100 px-1.5 py-0.5 rounded text-sky-700">POST /api/v1/ai/parse-whatsapp</code>, lalu Express memvalidasi skema Joi dan meneruskannya ke FastAPI sebelum riwayat disimpan ke database.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Simulasi Chat Masuk dari WhatsApp:
              </label>
              <div className="flex gap-2">
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ketik simulasi pesan WhatsApp pelanggan..."
                  className="flex-1"
                />
                <Button 
                  onClick={handleTestParser}
                  disabled={parsingLoading}
                  className="gap-2 shrink-0"
                >
                  {parsingLoading ? 'Memproses...' : 'Kirim via Gateway'}
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {parsingResult && (
              <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto space-y-2">
                <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                  <span className="text-emerald-400 font-bold">RESPONS RESMI EXPRESS GATEWAY (JSON)</span>
                  <span className="text-slate-400">Status: {parsingResult.status}</span>
                </div>
                <pre>{JSON.stringify(parsingResult, null, 2)}</pre>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 mt-auto">
        <div className="max-w-6xl mx-auto px-4 text-xs text-slate-500 flex items-center justify-between">
          <span>Proyek Capstone Asah 2026 Dicoding-GoTo • Tim A26-CS042</span>
          <span>Lead Full-Stack: Daffa Ramadhia Nova</span>
        </div>
      </footer>
    </div>
  );
}
