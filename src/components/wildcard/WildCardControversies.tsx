import React from 'react';
import { controversySourceLine, groupControversies } from '../../lib/wildcard/analytics';
import { type LegalRecord, type WildCardProfile } from '../../lib/wildcard/types';

const COLS: Array<{ key: 'proven' | 'ongoing' | 'unproven'; title: string; hint: string; cls: string }> = [
  { key: 'proven', title: 'Prouvé / condamné', hint: 'Condamnations, décisions et acquittements sourcés. Une accusation n’apparaît pas ici.', cls: 'border-red-400/30 bg-red-500/10' },
  { key: 'ongoing', title: 'Affaires en cours', hint: 'Procédures ou enquêtes sourcées, non tranchées.', cls: 'border-amber-400/30 bg-amber-500/10' },
  { key: 'unproven', title: 'Soupçons non prouvés', hint: 'Allégations sourcées, au conditionnel. Ce n’est pas une condamnation.', cls: 'border-white/15 bg-white/5' },
];

function Item({ item }: { item: LegalRecord }) {
  const source = controversySourceLine(item);
  return (
    <li className="rounded-lg border border-white/10 bg-black/30 p-3 text-sm">
      <div className="text-[10px] uppercase tracking-wider text-zinc-400">{item.kind}</div>
      <p className="mt-1 text-zinc-100">{item.summary}</p>
      {source && <p className="mt-1 text-xs text-zinc-500">{source}</p>}
    </li>
  );
}

export const WildCardControversies: React.FC<{ profile: WildCardProfile }> = ({ profile }) => {
  const groups = groupControversies(profile.legal);
  return (
    <div data-testid="wildcard-controversies">
      <p className="mb-3 text-xs text-zinc-400">Uniquement des faits liés à une source. Une accusation n’est pas une condamnation. L’absence de preuve n’est pas une preuve d’absence.</p>
      {groups.noneFound && !groups.proven.length && !groups.ongoing.length && !groups.unproven.length && (
        <p className="mb-3 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-zinc-300">
          {profile.isFiction ? 'Personnage de fiction : pas d’historique judiciaire réel.' : 'Aucun historique judiciaire n’a été trouvé dans les sources consultées.'}
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        {COLS.map((col) => {
          const list = groups[col.key];
          return (
            <section key={col.key} className={`rounded-2xl border p-3 ${col.cls}`}>
              <h3 className="text-sm font-semibold text-white">{col.title}</h3>
              <p className="mt-1 text-[11px] text-zinc-400">{col.hint}</p>
              {list.length === 0 ? (
                <p className="mt-3 text-sm italic text-zinc-400">Aucun élément sourcé dans cette colonne.</p>
              ) : (
                <ul className="mt-3 space-y-2">{list.map((item, i) => <Item key={`${item.kind}-${i}`} item={item} />)}</ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};

export default WildCardControversies;
