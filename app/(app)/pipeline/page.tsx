import { KanbanSquare } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export const metadata = { title: 'Pipeline' };

export default function Page() {
  return <ComingNext title="Pipeline" icon={KanbanSquare} step="10" message="Every open opportunity from lead to signature, with hardware and annuity value." />;
}
