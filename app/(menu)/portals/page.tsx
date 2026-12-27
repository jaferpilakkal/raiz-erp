import Link from "next/link";
import { redirect } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";
import { NAV_ICONS } from "@/components/nav-icons";
import { InstitutionName } from "@/components/ui/institution-name";
import { MetaList } from "@/components/ui/meta-list";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { requireUser } from "@/lib/auth";
import { rolesOf } from "@/lib/authz";
import { today } from "@/lib/db/applications";
import { institutionTones } from "@/lib/db/institutions";
import { menuCounts } from "@/lib/db/menu";
import { myClasses } from "@/lib/db/teachers/classes";
import { formatDay } from "@/lib/format";
import { MENU_PAGE, landing, portalsOf } from "@/lib/portals";

export const metadata = { title: "Portals" };

/**
 * The portal menu (ADR-052; `docs/wireframes/raiz-portal-menu-wireframe.html` N1, N2): one tile for each portal the
 * login may use, in one order for everyone, a yellow number where something waits inside. Only a login with more than
 * one portal sees it: with one it is sent into that portal, with none to My page. This is where every sign-in arrives.
 */
export default async function PortalsPage() {
  const user = await requireUser();
  const [counts, tones, classes] = await Promise.all([
    menuCounts(user),
    institutionTones(user),
    myClasses(user, today()),
  ]);
  const portals = portalsOf(user, counts, classes);
  const lands = landing(portals);
  if (lands !== MENU_PAGE) redirect(lands);
  return (
    <Page template="dashboard" data-testid="portal-menu" data-role={rolesOf(user).join(" ")} className="grid gap-6">
      <PageHeader
        title="Portals"
        meta={
          <MetaList>
            {formatDay(today())}
            {Object.keys(tones)
              .sort()
              .map((name) => (
                <InstitutionName key={name} name={name} />
              ))}
          </MetaList>
        }
      />
      <nav aria-label="Portals">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))]">
          {portals.map((p) => {
            const Icon = NAV_ICONS[p.icon];
            return (
              <li key={p.key}>
                <Link
                  prefetch={false}
                  href={p.href}
                  data-testid="portal-tile"
                  className="relative grid h-full min-h-28 content-start gap-1 rounded-lg border bg-card p-4 transition-colors hover:border-primary hover:bg-accent max-md:border-0 max-md:active:opacity-70"
                >
                  <span className="contents max-md:mb-2 max-md:grid max-md:size-12 max-md:place-items-center max-md:rounded-lg max-md:bg-secondary">
                    <Icon aria-hidden="true" className="mb-2 size-6 text-primary max-md:mb-0" />
                  </span>
                  <span className="font-semibold text-brand-deep">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.line}</span>
                  {p.count > 0 && (
                    <span
                      className="absolute top-3 right-3 rounded-full bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground"
                      data-testid="tile-count"
                    >
                      {p.count}
                      <span className="sr-only"> waiting</span>
                    </span>
                  )}
                  <LinkPending />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </Page>
  );
}
