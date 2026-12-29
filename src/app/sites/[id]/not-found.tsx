import { RecordsEmpty } from "@/components/records/page-states";
import { text } from "@/lib/text";

export default function NotFound() {
  const words = text.sites;
  return (
    <RecordsEmpty
      title={words.notFoundTitle}
      description={words.notFoundText}
      actionHref="/sites"
      actionLabel={words.backToList}
    />
  );
}
