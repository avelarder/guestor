import { Suspense } from "react";

async function Slug({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <h1 className="text-2xl font-semibold">{slug}</h1>;
}

export default function GuestPropertyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <Suspense fallback={null}>
        <Slug params={params} />
      </Suspense>
    </main>
  );
}
