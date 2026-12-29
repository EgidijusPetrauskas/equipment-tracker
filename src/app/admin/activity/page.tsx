import { formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/lib/session";
import {
  endOfZonedDay,
  listActivity,
  listActivityEntityTypes,
  startOfZonedDay,
} from "@/lib/activity-query";
import { listUsers } from "@/lib/users";
import { ActivityPanel } from "../components/activity-panel";

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const actorUserId = first(params.person);
  const entityType = first(params.type) || "all";
  const fromDate = first(params.from);
  const toDate = first(params.to);
  const page = Number(first(params.page) || "1");

  const [users, types, activity] = await Promise.all([
    listUsers(),
    listActivityEntityTypes(),
    listActivity({
      actorUserId: actorUserId || undefined,
      entityType,
      from: fromDate ? startOfZonedDay(fromDate) : undefined,
      to: toDate ? endOfZonedDay(toDate) : undefined,
      page: Number.isFinite(page) ? page : 1,
    }),
  ]);

  return (
    <ActivityPanel
      people={users.map((user) => ({ id: user.id, name: user.name }))}
      types={types}
      rows={activity.rows.map((row) => ({
        id: row.id,
        createdLabel: formatDateTime(row.createdAt),
        sentence: row.sentence,
      }))}
      total={activity.total}
      page={activity.page}
      pageSize={activity.pageSize}
      filters={{
        person: actorUserId,
        type: entityType,
        from: fromDate,
        to: toDate,
      }}
    />
  );
}
