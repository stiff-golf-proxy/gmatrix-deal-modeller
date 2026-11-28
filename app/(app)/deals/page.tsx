import { Briefcase } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export const metadata = { title: 'Deals' };

export default function Page() {
  return <ComingNext title="Deals" icon={Briefcase} step="4–6" message="Model a deal as a sale, a rental or a custom schedule, and compare them side by side." />;
}
