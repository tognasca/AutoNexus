import { useEffect, useState } from 'react';
import { request } from '../../services/api';

interface Settings { focus: boolean; nuvem: boolean; production: boolean }
interface Note { status: string | null; key: string | null; protocol: string | null; production: boolean }

export function FiscalLookup({ vehicleId }: { vehicleId?: string }) {
  const [settings, setSettings] = useState<Settings>();
  const [provider, setProvider] = useState('focus');
  const [reference, setReference] = useState('');
  const [result, setResult] = useState<Note>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (vehicleId) return;
    void request<Settings>('/fiscal/settings').then(setSettings)
      .catch(() => setError('Não foi possível carregar o status fiscal.'));
  }, [vehicleId]);

  return <section className="mt-4 space-y-3 rounded-xl border border-slate-700 p-4 text-white">
    <h2 className="font-semibold">{vehicleId ? 'Consultar NF-e' : 'Provedores de NF-e'}</h2>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {!vehicleId && settings && <ul className="text-sm text-slate-300">
      <li>Ambiente: {settings.production ? 'Produção' : 'Homologação'}</li>
      <li>Focus NFe: {settings.focus ? 'Credencial configurada' : 'Aguardando credencial no servidor'}</li>
      <li>Nuvem Fiscal: {settings.nuvem ? 'Credenciais configuradas' : 'Aguardando credenciais no servidor'}</li>
    </ul>}
    {vehicleId && <form className="space-y-3" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError(''); setResult(undefined);
      try {
        setResult(await request<Note>(`/fiscal/vehicles/${vehicleId}/lookup`, {
          method: 'POST', body: JSON.stringify({ provider, reference: reference.trim() }),
        }));
      } catch (err) { setError(err instanceof Error ? err.message : 'Falha ao consultar a NF-e.'); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy} className="space-y-2">
        <label className="block text-sm">Provedor
          <select className="ml-2 rounded bg-slate-950 p-2" value={provider} onChange={event => { setProvider(event.target.value); setResult(undefined); }}>
            <option value="focus">Focus NFe</option><option value="nuvem">Nuvem Fiscal</option>
          </select>
        </label>
        <label className="block text-sm">{provider === 'focus' ? 'Referência na Focus NFe' : 'ID na Nuvem Fiscal'}
          <input required maxLength={120} className="block w-full rounded bg-slate-950 p-2"
            value={reference} onChange={event => { setReference(event.target.value); setResult(undefined); }} />
        </label>
        <button className="rounded bg-blue-700 px-4 py-2 text-sm">{busy ? 'Consultando…' : 'Consultar'}</button>
      </fieldset>
    </form>}
    {result && <dl className="space-y-1 break-all text-sm" role="status">
      <dt>Ambiente</dt><dd>{result.production ? 'Produção' : 'Homologação'}</dd>
      <dt>Situação</dt><dd>{result.status ?? 'Indisponível'}</dd>
      <dt>Chave de acesso</dt><dd>{result.key ?? 'Indisponível'}</dd>
      <dt>Protocolo</dt><dd>{result.protocol ?? 'Indisponível'}</dd>
    </dl>}
  </section>;
}
