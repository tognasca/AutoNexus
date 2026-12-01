import { useState } from 'react';
import { formatCurrency } from '../../utils/formatters';

import { creditLine } from '../../utils/tradeCredit';

const amount = (value: string) => Math.round(Number(value) * 100);
const display = (cents: number) => formatCurrency(cents / 100);
const fields = [
  ['resale', 'Preço esperado de revenda'],
  ['preparation', 'Preparação'],
  ['other', 'Outras despesas'],
  ['target', 'Margem desejada em reais'],
  ['offer', 'Valor negociado na troca'],
] as const;

export function TradeAppraisal({ description, onApply }: {
  description: string;
  onApply: (description: string) => void;
}) {
  const [values, setValues] = useState({ resale: '', preparation: '', other: '', target: '', offer: '' });
  const resale = amount(values.resale);
  const costs = amount(values.preparation) + amount(values.other);
  const target = amount(values.target);
  const offer = amount(values.offer);
  const valid = Object.values(values).every(value => Number.isFinite(Number(value)) && Number(value) >= 0 &&
    Number(value) <= 100000000);
  const ceiling = resale - costs - target;
  const margin = resale - costs - offer;
  const canCalculate = valid && resale > 0 && values.target !== '';
  const accepted = canCalculate && offer > 0;
  const applyText = description.replace(creditLine, '').trim();
  const creditText = (offer / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nextDescription = [applyText, 'Crédito da troca: R$ ' + creditText].filter(Boolean).join('\n');
  const [notice, setNotice] = useState('');

  return <details className="rounded-lg border border-slate-700 p-3">
    <summary className="cursor-pointer text-sm font-semibold">Avaliar veículo da troca</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-400">Use a FIPE como referência e informe o preço pelo qual a loja espera revender o usado.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, label]) => <label key={key} className="text-sm">{label} (R$)
          <input type="number" inputMode="decimal" step="any" value={values[key]}
            onChange={event => { setValues({ ...values, [key]: event.target.value }); setNotice(''); }}
            className="mt-1 w-full rounded-lg bg-slate-950 p-2" />
        </label>)}
      </div>
      {!valid && <p className="text-sm text-rose-300">Confira os valores informados.</p>}
      {canCalculate && <div className="space-y-1 text-sm">
        <p className="font-semibold">Teto de compra: {display(Math.max(0, ceiling))}</p>
        {ceiling < 0 && <p className="text-amber-300">O preço de revenda não cobre os custos e a margem desejada.</p>}
        {accepted && <p className={offer > ceiling ? 'text-amber-300' : 'text-emerald-300'}>
          Margem estimada: {display(margin)}{offer > ceiling && ' · Abaixo da margem desejada'}
        </p>}
      </div>}
      {accepted && <button type="button" disabled={nextDescription.length > 500}
        onClick={() => { onApply(nextDescription); setNotice('Crédito incluído. Salve o atendimento para gravar a proposta.'); }}
        className="rounded-lg bg-slate-800 px-3 py-2 text-sm disabled:opacity-50">Usar crédito na proposta e nas parcelas</button>}
      {accepted && nextDescription.length > 500 && <p className="text-xs text-amber-300">Reduza a descrição da troca para incluir o crédito.</p>}
      {notice && <p role="status" className="text-xs text-emerald-300">{notice}</p>}
    </div>
  </details>;
}
