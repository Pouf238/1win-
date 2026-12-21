// ==========================================================================
// Amas Assurances — Détail de la prime (lignes de la fiche officielle)
// L'IPT et la CEDEAO n'apparaissent que lorsque la fiche en compte.
// ==========================================================================
import { ROWS, ROW_LABELS } from "@/lib/pricing";
import type { TariffRowKey } from "@/lib/tarifs-data";

const nf = (n: number) => Math.round(n).toLocaleString("fr-FR");

export function PrimeTable({ rows }: { rows: Record<TariffRowKey, number> }) {
  const keys = ROWS.filter((k) => (k !== "ipt" && k !== "cedeao") || rows[k] > 0);
  return (
    <table className="prime-table">
      <tbody>
        {keys.map((k) => (
          <tr key={k} className={k === "ttc" ? "is-total" : k === "nette" ? "is-sub" : undefined}>
            <th scope="row">{ROW_LABELS[k]}</th>
            <td>
              {nf(rows[k])} <span>FCFA</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
