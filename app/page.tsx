import Link from "next/link";

const screens = [
  ["/pass", "My pass"],
  ["/team", "My team and room"],
  ["/schedule", "Schedule and timer"],
  ["/help", "Help desk"],
  ["/scan", "Scanner (volunteers)"],
  ["/judging", "Judging (judges)"],
  ["/admin", "Dashboard (organisers)"],
] as const;

export default function Home() {
  return (
    <main>
      <h1>Hackathon HQ</h1>
      <ul>
        {screens.map(([href, label]) => (
          <li key={href}>
            <Link href={href}>{label}</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
