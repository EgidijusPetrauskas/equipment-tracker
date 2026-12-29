import { RecordsEmpty } from "@/components/records/page-states";

export default function NotFound() {
  return (
    <RecordsEmpty
      title="Employee not found"
      description="That person is not in the employee list."
      actionHref="/employees"
      actionLabel="Back to employees"
    />
  );
}
