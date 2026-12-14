import type { Dossier as DossierData } from "../contracts/views.ts";
import { shortDate } from "../lib/dates.ts";

const initials = (name: string | null, email: string) =>
  (name ?? email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

const host = (url: string) => new URL(url).hostname;

function Brief({ brief }: { brief: DossierData["brief"] }) {
  if (brief.state === "ready") return <p>{brief.statements.map((s) => s.text).join(" ")}</p>;
  if (brief.state === "pending") return <p>Writing the brief…</p>;
  return <p>{brief.message}</p>;
}

type Props = { dossier: DossierData; open: boolean; onToggle: (open: boolean) => void };

export function Dossier({ dossier: d, open, onToggle }: Props) {
  const names = d.attendees.map((a) => a.name ?? a.email).join(", ");
  const count = d.threads.length;
  return (
    <details className="card dz" open={open} onToggle={(e) => onToggle(e.currentTarget.open)} data-dossier={d.calendarEventId}>
      <summary className="dz-head">
        <div className="dz-title">
          <h2>{d.title}</h2>
          {d.company && <span className="co">{d.company.name}</span>}
          {d.company && <span className={`stage ${d.company.stage.toLowerCase()}`}>{d.company.stage === "PROSPECT" ? "Prospect" : "Contract"}</span>}
          {d.company && (
            <a className="notion" href={d.company.notionUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
              Notes in Notion ↗
            </a>
          )}
          <span className="chev" style={{ marginLeft: d.company ? "0.4rem" : "auto" }} />
        </div>
        <span className="oneline">{names} · {count} {count === 1 ? "email" : "emails"}</span>
        <div className="people-row people">
          <div className="people">
            {d.attendees.map((a) => (
              <span className="person" key={a.email} title={a.email}><i>{initials(a.name, a.email)}</i>{a.name ?? a.email}</span>
            ))}
          </div>
        </div>
      </summary>
      <div className="lead">
        <Brief brief={d.brief} />
        {d.truncatedPages.map((p) => (
          <p className="trunc" key={p.url}>
            The brief read only the start of <a href={p.url} target="_blank" rel="noopener noreferrer">{p.title} ↗</a>
          </p>
        ))}
      </div>
      <div className="tiles">
        <div className="tile">
          <h3>Email</h3>
          {count === 0 ? <p className="about">No email threads found.</p> : (
            <ul className="rows">
              {d.threads.map((t) => (
                <li key={t.threadId}>
                  <a href={t.url} target="_blank" rel="noopener noreferrer" title="Open in Gmail">
                    <b>{t.subject}</b><time>{shortDate(t.date)}</time><small>{t.openingLine}</small>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="tile">
          <h3>Company</h3>
          {d.company ? (
            <>
              {d.company.website?.description && <p className="about">{d.company.website.description}</p>}
              {d.company.website && (
                <p className="about-links"><a href={d.company.website.url} target="_blank" rel="noopener noreferrer">{host(d.company.website.url)} ↗</a></p>
              )}
              {d.company.news.length > 0 && (
                <>
                  <h4>In the news</h4>
                  <ul className="rows news">
                    {d.company.news.map((n) => (
                      <li key={n.url}>
                        <a href={n.url} target="_blank" rel="noopener noreferrer" title="Open the article">
                          <b>{n.title}</b><time>{shortDate(n.publishedAt)}</time><small>{n.source} ↗</small>
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : <p className="about">No company matched these attendees.</p>}
        </div>
      </div>
    </details>
  );
}
