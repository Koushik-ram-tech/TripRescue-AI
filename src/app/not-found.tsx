import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="login">
      <div className="login-card">
        <h1>Page not found</h1>
        <p>This route is not part of the recovery workspace.</p>
        <Link href="/">Back to dashboard →</Link>
      </div>
    </main>
  );
}
