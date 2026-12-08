'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="login">
      <div className="login-card">
        <h1>Let’s reconnect.</h1>
        <p>The workspace could not load. Saved cases remain in the database.</p>
        <button onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
