import { redirect } from 'next/navigation';

/** The comparison now lives on the deal itself (Deal Cockpit: Both side by side, Stress test, CSV). */
export default async function ComparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/deals/${id}`);
}
