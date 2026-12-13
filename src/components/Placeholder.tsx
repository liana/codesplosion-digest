export function Placeholder({ title, blurb }: { title: string; blurb: string }) {
  return (
    <main className="center">
      <h1>{title}</h1>
      <p>{blurb}.</p>
      <p className="pending">This page arrives with the newsletters slice.</p>
    </main>
  );
}
