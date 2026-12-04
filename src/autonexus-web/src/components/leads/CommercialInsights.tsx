import { useEffect, useState } from 'react';
import { request } from '../../services/api';
import { formatCurrency } from '../../utils/formatters';

interface StockItem { id: string; title: string; days: number; listedValue: number | null; cost: number }
interface Insights {
  bands: { min: number; count: number }[];
  capital: number;
  vehicles: StockItem[];
  channels: { source: string; leads: number; sales: number }[];
}

function StockReview({ vehicle }: { vehicle: StockItem }) {
  const [discount, setDiscount] = useState('');
  const [buyers, setBuyers] = useState<{ id: string; name: string }[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const value = Number(discount);
  const price = vehicle.listedValue;
  return <details className="rounded-lg border border-nexus-border p-3">
    <summary className="cursor-pointer">{vehicle.title} · {vehicle.days} dias</summary>
    {price != null && <label className="mt-2 block text-sm">Desconto em reais
      <input className="ml-2 rounded bg-slate-950 p-2" type="number" inputMode="decimal" value={discount}
        onChange={event => setDiscount(event.target.value)} />
      <span className="ml-2">{Number.isFinite(value) && value >= 0 && value <= price
        ? 'Margem estimada: ' + formatCurrency(price - vehicle.cost - value)
        : 'Informe um desconto entre zero e o preço anunciado.'}</span>
    </label>}
    <button type="button" disabled={busy} className="mt-2 rounded bg-slate-800 px-3 py-2 text-sm" onClick={async () => {
      setBusy(true); setError(false);
      try { setBuyers(await request<{ id: string; name: string }[]>(`/launch/vehicles/${vehicle.id}/interested`)); }
      catch { setError(true); }
      finally { setBusy(false); }
    }}>{busy ? 'Consultando…' : 'Consultar interessados'}</button>
    {error && <p role="alert">Não foi possível consultar os interessados.</p>}
    {buyers && (buyers.length ? <ul>{buyers.map(buyer => <li key={buyer.id}>{buyer.name}</li>)}</ul>
      : <p className="text-sm text-slate-400">Nenhum interessado encontrado.</p>)}
  </details>;
}

export function CommercialInsights() {
  const [data, setData] = useState<Insights>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void request<Insights>('/commercial-insights').then(value => {
      if (active) setData(value);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  return <section className="mx-auto max-w-7xl space-y-4 p-4 text-white">
    <h2 className="text-xl font-bold">Giro de estoque e conversão</h2>
    {error && <p role="alert">Não foi possível carregar os indicadores.</p>}
    {!error && !data && <p role="status">Carregando indicadores…</p>}
    {data && <>
      <p>Capital estimado no estoque: {formatCurrency(data.capital)}</p>
      <ul className="grid gap-2 sm:grid-cols-3">{data.bands.map(band => <li key={band.min}
        className="rounded-lg border border-nexus-border p-3">{band.min}+ dias · {band.count} veículos</li>)}</ul>
      <h3 className="font-semibold">Leads dos últimos 90 dias por canal</h3>
      {data.channels.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th>Origem</th><th>Leads</th><th>Marcados como venda</th><th>Conversão</th></tr></thead>
        <tbody>{data.channels.map(channel => <tr key={channel.source}><td>{channel.source}</td><td>{channel.leads}</td>
          <td>{channel.sales}</td><td>{(channel.sales / channel.leads).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })}</td></tr>)}</tbody>
      </table></div> : <p className="text-sm text-slate-400">Nenhum lead registrado no período.</p>}
      <h3 className="font-semibold">Veículos mais antigos no estoque</h3>
      {data.vehicles.map(vehicle => <StockReview key={vehicle.id} vehicle={vehicle} />)}
    </>}
  </section>;
}
