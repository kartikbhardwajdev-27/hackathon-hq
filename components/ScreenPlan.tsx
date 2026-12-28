/** Placeholder for a screen that is designed but not built yet. */
export function ScreenPlan({ title, items }: { title: string; items: string[] }) {
  return (
    <main>
      <h1>{title}</h1>
      <p>Planned for this screen:</p>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </main>
  );
}
