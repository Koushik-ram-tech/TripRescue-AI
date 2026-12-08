'use client';
import styles from './dashboard.module.css';
export function RequirementEditor({
  date,
  budget,
  strict,
  timing,
  onDraft,
}: {
  date: string | null;
  budget: number | null;
  strict: boolean;
  timing: string;
  onDraft: (text: string) => void;
}) {
  return (
    <details className={styles.expandable}>
      <summary className={styles.expandableHeader}>Edit travel details</summary>
      <form
        className={styles.expandableContent}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const amount = String(data.get('budget') || '');
          onDraft(
            `Change departure to ${data.get('date')} ${data.get('timing')}.${amount ? ` Budget ${strict ? 'under' : 'up to'} ₹${amount}.` : ''}`,
          );
        }}
      >
        <div className={styles.detailGrid}>
          <label>
            Departure date
            <input name="date" type="date" defaultValue={date ?? ''} required />
          </label>
          <label>
            Total budget (INR)
            <input name="budget" type="number" min="1" max="10000000" defaultValue={budget ?? ''} />
          </label>
          <label>
            Departure window
            <select
              name="timing"
              defaultValue={timing.toLowerCase() === 'any' ? 'any time' : timing.toLowerCase()}
            >
              {['any time', 'morning', 'afternoon', 'evening', 'night'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <p className={styles.context}>
          This prepares a correction for review. Send it to the assistant, then confirm the
          validated requirements. It does not search or book.
        </p>
        <button className={styles.buttonGhost}>Use correction in assistant</button>
      </form>
    </details>
  );
}
