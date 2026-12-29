import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function StubPage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>This screen is not built yet</EmptyTitle>
          <EmptyDescription>
            The foundation is in place. The working {title.toLowerCase()} screen will land here next.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  );
}
