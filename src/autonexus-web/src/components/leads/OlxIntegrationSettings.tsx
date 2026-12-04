import { useEffect, useState } from 'react';
import { request } from '../../services/api';

interface OlxStatus { enabled: boolean; lastReceivedAt: string | null }

export function OlxIntegrationSettings() {
  const [status, setStatus] = useState<OlxStatus>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void request<OlxStatus>('/integrations/olx/status').then(value => {
      if (active) setStatus(value);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  return <section className="rounded-xl border border-nexus-border bg-nexus-card p-5 text-white">
    <h2 className="font-semibold">Integrações</h2>
    <h3 className="mt-3 text-sm font-semibold">Recebimento de leads da OLX</h3>
    <p className="mt-2 text-sm text-slate-400" role="status">
      {error ? 'Não foi possível consultar a integração.' : !status ? 'Consultando…' :
        status.enabled ? 'Endpoint configurado' : 'Aguardando configuração do token da loja no servidor'}
    </p>
    {status && <p className="mt-1 text-sm text-slate-400">
      {status.lastReceivedAt ? 'Último lead OLX registrado em ' + new Date(status.lastReceivedAt).toLocaleString('pt-BR') : 'Nenhum lead OLX registrado.'}
    </p>}
  </section>;
}
