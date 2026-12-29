import { Suspense } from "react";
import { HomeScreen } from "@/components/home-screen";
import { ScreenSkeleton } from "@/components/screen-skeleton";
import { firstValue, type SearchParams } from "@/lib/paging";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ScreenSkeleton screen="home" />}>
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
