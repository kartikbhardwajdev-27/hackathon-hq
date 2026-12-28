import Link from "next/link";

const screens = [
  ["/pass", "My pass"],
  ["/team", "My team and room"],
  ["/schedule", "Schedule and timer"],
  ["/rest", "My rest"],
  ["/help", "Help desk"],
  ["/room", "My room (coordinators)"],
  ["/duty", "My duty (coordinators and volunteers)"],
  ["/scan", "Scanner (volunteers)"],
  ["/judging", "Judging (judges)"],
  ["/admin", "Dashboard (organisers)"],
  ["/admin/duty", "Duty rota (organisers)"],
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
