'use client';
import { passengerApi as api } from '../passenger/api';
import { useEffect, useState } from 'react';
import { ArrowRight, Search as SearchIcon, AlertTriangle } from 'lucide-react';
import type { SerpApiSearch } from '../../server/booking';
import type { SerpApiFlightResult } from '../../lib/types';
import styles from './dashboard.module.css';

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function FlightComparison({ results }: { results: SerpApiFlightResult[] }) {
  return (
    <div style={{ overflowX: 'auto', marginBottom: 16 }}>
      <table className={styles.comparison}>
        <caption>Compare returned research options</caption>
        <thead>
          <tr>
            <th>Airline</th>
            <th>Total price</th>
            <th>Departure (local)</th>
            <th>Duration / stops</th>
            <th>Warnings</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r) => (
            <tr key={r.id}>
              <td>{[...new Set(r.flights.map((f) => f.airline))].join(', ')}</td>
              <td>
                {r.price === null ? 'Unknown' : `${r.currency} ${r.price.toLocaleString('en-IN')}`}
              </td>
              <td>{r.flights[0]?.departureTime ?? 'Unknown'}</td>
              <td>
                {formatDuration(r.totalDuration)} · {r.stops} stop(s)
              </td>
              <td style={{ fontSize: 11 }}>
                {r.preferenceWarnings === undefined
                  ? 'Earlier result; confirm requirements and search again.'
                  : r.preferenceWarnings.join(' ') ||
                    'No flagged preference mismatches; verify fare and baggage with seller.'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlightCard({ result: r }: { result: SerpApiFlightResult }) {
  const [expanded, setExpanded] = useState(false);
  const bagExtensions = r.flights.flatMap((f) =>
    f.extensions.filter((e) => /bag|luggage|carry|check/i.test(e)),
  );

  return (
    <article className={styles.flightCard}>
      <div className={styles.flightHeader}>
        <div>
          <div className={styles.flightRoute}>
            {[...new Set(r.flights.map((f) => f.airline))].join(', ')}
            <span className={styles.flightArrow}>·</span>
            {r.flights[0]?.origin} <ArrowRight size={14} style={{ color: 'var(--muted)' }} />{' '}
            {r.flights[r.flights.length - 1]?.destination}
          </div>
          <div className={styles.flightMeta}>
            <span>{r.stops === 0 ? 'Nonstop' : `${r.stops} stop${r.stops > 1 ? 's' : ''}`}</span>
            <span>{formatDuration(r.totalDuration)}</span>
            <span>{r.flights[0]?.travelClass}</span>
          </div>
        </div>
        <div>
          <div className={styles.flightPrice}>
            {r.price !== null
              ? `${r.currency === 'INR' ? '₹' : r.currency + ' '}${r.price.toLocaleString('en-IN')}`
              : 'Price unknown'}
          </div>
          <div className={styles.flightSource}>Total · {r.currency} · research only</div>
        </div>
      </div>

      <div className={styles.journeyFacts}>
        <div>
          <span>Departure · airport local</span>
          <strong>{r.flights[0]?.departureTime ?? 'Unknown'}</strong>
        </div>
        <div>
          <span>Arrival · airport local</span>
          <strong>{r.flights[r.flights.length - 1]?.arrivalTime ?? 'Unknown'}</strong>
        </div>
      </div>
      {/* Preference status */}
      {r.preferenceWarnings?.length ? (
        <div className={styles.flightWarning}>
          <AlertTriangle size={13} /> Alternative — preferences need review
        </div>
      ) : (
        <p style={{ fontSize: 12, color: 'var(--accent)', margin: '8px 0 0' }}>
          {r.preferenceWarnings === undefined
            ? 'Earlier result · preference checks unavailable; review before choosing'
            : 'Matches checked requirements and departure preference'}
        </p>
      )}
      {r.preferenceWarnings?.map((w) => (
        <p key={w} style={{ fontSize: 11, color: 'var(--muted)', margin: '2px 0' }}>
          {w}
        </p>
      ))}

      {r.rank === 'best' && (
        <p style={{ fontSize: 11, color: 'var(--muted)', margin: '4px 0' }}>
          Google Flights provider pick; this is not a guarantee of the best match for you.
        </p>
      )}

      {/* Expandable details */}
      <div className={styles.expandable} style={{ marginTop: 8 }}>
        <button
          className={styles.expandableHeader}
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
        >
          Flight details {expanded ? '▾' : '▸'}
        </button>
        {expanded && (
          <div className={styles.expandableContent}>
            <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8 }}>
              Observed {new Date(r.observedAt).toLocaleString()} · research only
            </p>
            {r.flights.map((f, n) => (
              <div
                key={n}
                style={{ padding: '8px 0', borderTop: n > 0 ? '1px solid var(--line)' : undefined }}
              >
                <p>
                  <strong>{f.airline}</strong> {f.flightNumber} · {f.travelClass}
                </p>
                <p>
                  {f.origin} ({f.originName}) → {f.destination} ({f.destinationName})
                </p>
                <p>
                  Depart {f.departureTime} → Arrive {f.arrivalTime} (airport local times) ·{' '}
                  {formatDuration(f.duration)}
                </p>
                {f.airplane && <p>Aircraft: {f.airplane}</p>}
                {f.legroom && <p>Legroom: {f.legroom}</p>}
                {f.oftenDelayed && (
                  <p style={{ color: 'var(--danger)' }}>⚠ Often delayed by over 30 min</p>
                )}
              </div>
            ))}
            {r.layovers.length > 0 && (
              <p>
                Layover{r.layovers.length > 1 ? 's' : ''}:{' '}
                {r.layovers
                  .map(
                    (l) =>
                      `${l.airportName} (${l.airport}) · ${formatDuration(l.duration)}${l.overnight ? ' · overnight' : ''}`,
                  )
                  .join(' → ')}
              </p>
            )}
            {bagExtensions.length > 0 && <p>Baggage: {bagExtensions.join('; ')}</p>}
            {r.carbonEmissions && (
              <p style={{ fontSize: 11, color: 'var(--muted)' }}>
                CO₂: {r.carbonEmissions.thisFlightKg} kg (
                {r.carbonEmissions.differencePercent > 0 ? '+' : ''}
                {r.carbonEmissions.differencePercent}% vs typical)
              </p>
            )}
          </div>
        )}
      </div>

      {r.googleFlightsUrl && (
        <p style={{ marginTop: 8, fontSize: 12 }}>
          <a
            href={r.googleFlightsUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent)' }}
          >
            View on Google Flights ↗
          </a>
          <span style={{ display: 'block', fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>
            External booking only. TripRescue does not sell tickets.
          </span>
        </p>
      )}
    </article>
  );
}

export default function FlightsPage({
  conversationId,
  version,
  confirmed,
  onReviseTiming,
}: {
  conversationId: string;
  version: number;
  confirmed: boolean;
  onReviseTiming: () => void;
}) {
  const [serpSearch, setSerpSearch] = useState<SerpApiSearch | null>(null);
  const [serpApiAvailable, setSerpApiAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sort, setSort] = useState('recommended');
  const [airline, setAirline] = useState('all');
  const [nonstop, setNonstop] = useState(false);
  const [limit, setLimit] = useState(6);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    let active = true;
    api<{ serpApiEnabled?: boolean }>('config')
      .then((cfg) => {
        if (active) setSerpApiAvailable(cfg.serpApiEnabled ?? false);
      })
      .catch(() => {
        if (active)
          setError('Could not load provider settings. Reload this page before searching.');
      });
    api<{ serpApiSearches: SerpApiSearch[] }>(`serpapi-history?id=${conversationId}`)
      .then((h) => {
        if (active)
          setSerpSearch(h.serpApiSearches.find((s) => s.conversation_version === version) ?? null);
      })
      .catch(() => {
        if (active)
          setError(
            'Could not restore saved flight research. Reload before searching again; your saved data has not been deleted.',
          );
      })
      .finally(() => {
        if (active) setRestoring(false);
      });
    return () => {
      active = false;
    };
  }, [conversationId, version]);

  const serpResults: SerpApiFlightResult[] = serpSearch
    ? typeof serpSearch.results === 'string'
      ? JSON.parse(serpSearch.results)
      : serpSearch.results
    : [];
  const carriers = [...new Set(serpResults.flatMap((r) => r.flights.map((f) => f.airline)))];
  const visible = serpResults
    .filter(
      (r) =>
        (airline === 'all' || r.flights.some((f) => f.airline === airline)) &&
        (!nonstop || r.stops === 0),
    )
    .sort((a, b) =>
      sort === 'price'
        ? (a.price ?? Infinity) - (b.price ?? Infinity)
        : sort === 'duration'
          ? a.totalDuration - b.totalDuration
          : sort === 'departure'
            ? (a.flights[0]?.departureTime ?? '').localeCompare(b.flights[0]?.departureTime ?? '')
            : 0,
    );
  const matches = visible.filter((r) => r.preferenceWarnings?.length === 0);
  const alternatives = visible.filter((r) => r.preferenceWarnings?.length !== 0);

  async function searchFlights() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<SerpApiSearch>('serpapi-search', { id: conversationId, version });
      setSerpSearch(result);
      const count = (
        typeof result.results === 'string' ? JSON.parse(result.results) : result.results
      ).length;
      setNotice(
        count > 0
          ? `${count} flight${count !== 1 ? 's' : ''} found. Ranked by your budget, timing preference and stop requirements. No results were fabricated.`
          : 'No flights found matching your requirements. Try adjusting dates, times, or budget.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setBusy(false);
    }
  }

  if (!serpApiAvailable && !serpSearch) {
    return (
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>Research flights</span>
        </div>
        {restoring && <p role="status">Restoring saved flight research…</p>}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>
          Flight research is unavailable in this session. You can still confirm your requirements or
          run a clearly marked fictional simulation.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className={styles.card} style={{ marginBottom: 20 }}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>Research flights — Google Flights</span>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
          Search real Google Flights data via SerpApi. Results show provider-reported schedules and
          INR prices, not guaranteed availability. TripRescue does not sell tickets.
        </p>
        <button
          className={styles.buttonPrimary}
          disabled={busy || restoring || !confirmed || !serpApiAvailable}
          onClick={searchFlights}
        >
          <SearchIcon size={16} /> Search Google Flights
        </button>
        {!confirmed && (
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>
            Confirm your travel requirements first.
          </p>
        )}
      </div>

      {serpSearch && serpSearch.conversation_version !== version && (
        <div className={styles.card} style={{ marginBottom: 16, borderColor: 'var(--danger)' }}>
          <p style={{ color: 'var(--danger)', fontSize: 13 }}>
            These results belong to earlier requirements. Confirm your updated details and search
            again before comparing them.
          </p>
        </div>
      )}

      {serpResults.length > 0 && (
        <div className={styles.filterBar} aria-label="Filter saved results">
          <label>
            Sort results
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recommended">Requirement match</option>
              <option value="price">Lowest price</option>
              <option value="departure">Earliest departure</option>
              <option value="duration">Shortest duration</option>
            </select>
          </label>
          <label>
            Airline
            <select value={airline} onChange={(e) => setAirline(e.target.value)}>
              <option value="all">All airlines</option>
              {carriers.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={nonstop}
              onChange={(e) => setNonstop(e.target.checked)}
            />{' '}
            Nonstop only
          </label>
          <span>
            {visible.length} of {serpResults.length} results · filters use saved data
          </span>
        </div>
      )}
      {serpResults.length > 0 && visible.length === 0 && (
        <p role="status">
          No saved results match these filters. Choose another airline or remove the nonstop filter.
        </p>
      )}
      {serpResults.length > 0 && (
        <>
          <div style={{ marginBottom: 16, fontSize: 14, color: 'var(--ink)' }}>
            {serpResults.length} flight{serpResults.length !== 1 ? 's' : ''} found.
            {serpSearch?.google_flights_url && (
              <>
                {' '}
                <a
                  href={serpSearch.google_flights_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--accent)' }}
                >
                  View all on Google Flights ↗
                </a>
              </>
            )}
          </div>

          {/* Timing warning */}
          {serpResults.every((r) =>
            r.preferenceWarnings?.some((w) => w.startsWith('Departure is outside')),
          ) && (
            <div className={styles.card} style={{ marginBottom: 16, borderColor: 'var(--danger)' }}>
              <p style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 8 }}>
                No returned flights satisfy your requested departure window. The options below are
                outside that window; changing your preference is your choice.
              </p>
              <button className={styles.buttonGhost} onClick={onReviseTiming}>
                Revise departure preference
              </button>
              <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                Review the draft in the conversation, send it and confirm your updated requirements.
                Search again only when ready.
              </p>
            </div>
          )}

          <div className={styles.resultSummary} aria-label="Result groups">
            <span>
              <strong>{matches.length}</strong> matching checked preferences
            </span>
            <span>
              <strong>{alternatives.length}</strong> alternatives needing review
            </span>
            <span>Research only · confirm fare and availability with seller</span>
          </div>
          {/* Matching flights */}
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 12 }}>
            Matches checked requirements ({matches.length})
          </h3>
          {matches.length === 0 && (
            <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
              No returned option matches all checked requirements and preferences. Alternatives need
              your review.
            </p>
          )}
          {matches.length > 0 && (
            <details>
              <summary>Compare matching flights</summary>
              <FlightComparison results={matches} />
            </details>
          )}
          {matches.slice(0, limit).map((r) => (
            <FlightCard key={r.id} result={r} />
          ))}

          {matches.length > limit && (
            <button className={styles.buttonGhost} onClick={() => setLimit((n) => n + 6)}>
              Show more matching flights
            </button>
          )}
          {/* Alternatives */}
          {alternatives.length > 0 && (
            <details style={{ marginTop: 16 }}>
              <summary
                style={{
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--ink-secondary)',
                  marginBottom: 8,
                }}
              >
                Alternative results — preference or evidence warnings ({alternatives.length})
              </summary>
              <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 12 }}>
                These are not personally optimal recommendations. Review the mismatches before
                choosing.
              </p>
              <details className={styles.secondaryDetails}>
                <summary>Compare alternative flights</summary>
                <FlightComparison results={alternatives} />
              </details>
              {alternatives.map((r) => (
                <FlightCard key={r.id} result={r} />
              ))}
            </details>
          )}
        </>
      )}

      {serpSearch && serpResults.length === 0 && (
        <div className={styles.card}>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            No returned flights satisfy your requirements, including the requested departure window
            and budget. Review your preferences before searching again. No flights were fabricated.
          </p>
        </div>
      )}

      {error && <div className={styles.error}>{error}</div>}
      {notice && <p style={{ marginTop: 12, fontSize: 13, color: 'var(--accent)' }}>{notice}</p>}
      {restoring && <p role="status">Restoring saved flight research…</p>}
      {busy && <p className={styles.saving}>Searching flights…</p>}
    </div>
  );
}
