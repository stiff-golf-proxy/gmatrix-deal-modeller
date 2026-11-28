import { Gauge } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export default function OverviewPage() {
  return <ComingNext title="Overview" subtitle="Overhead coverage" icon={Gauge} step="10" message="How much of the monthly overheads the annuity book covers, and when it reaches 100%." />;
}
