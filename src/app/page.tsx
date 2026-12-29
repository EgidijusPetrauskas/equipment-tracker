import { Suspense } from "react";
import { HomeScreen } from "@/components/home-screen";
import { ScreenSkeleton } from "@/components/screen-skeleton";
import { firstValue, type SearchParams } from "@/lib/paging";
import { text } from "@/lib/text";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ScreenSkeleton title={text.home.title} />}>
      <HomePageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomePageContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <HomeScreen query={firstValue((await searchParams).q)} />;
}
