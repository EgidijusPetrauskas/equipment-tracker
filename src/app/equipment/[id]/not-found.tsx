import { RecordsEmpty } from "@/components/records/page-states";

export default function NotFound() {
  return (
    <RecordsEmpty
      title="Equipment not found"
      description="That item is not in the equipment list."
      actionHref="/equipment"
      actionLabel="Back to equipment"
    />
  );
}
