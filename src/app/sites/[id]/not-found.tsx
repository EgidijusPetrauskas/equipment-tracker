import { RecordsEmpty } from "@/components/records/page-states";

export default function NotFound() {
  return (
    <RecordsEmpty
      title="Site not found"
      description="That warehouse or job site is not in the list."
      actionHref="/sites"
      actionLabel="Back to sites"
    />
  );
}
