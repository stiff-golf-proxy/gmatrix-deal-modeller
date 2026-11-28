import { Users } from 'lucide-react';
import { ComingNext } from '@/components/shell/ComingNext';

export const metadata = { title: 'Customers' };

export default function Page() {
  return <ComingNext title="Customers" icon={Users} step="3" message="Customer records used on deals, proposals and agreements." />;
}
