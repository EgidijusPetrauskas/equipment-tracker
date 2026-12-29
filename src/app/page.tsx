import { Suspense } from "react";
import { HomeScreen } from "@/components/home-screen";
import { ScreenSkeleton } from "@/components/screen-skeleton";

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<ScreenSkeleton title="Home" />}>
      <HomePageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomePageContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const params = await searchParams;
  const raw = params.q;
  const query = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
  return <HomeScreen query={query} />;
}
