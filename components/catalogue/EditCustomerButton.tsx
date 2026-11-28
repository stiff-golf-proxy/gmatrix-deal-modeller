'use client';

import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { CustomerForm, type CustomerData } from './CustomerForm';

export function EditCustomerButton({ customer }: { customer: CustomerData }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Pencil className="size-4" aria-hidden /> Edit
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Edit ${customer.companyName}`}>
        {open ? <CustomerForm customer={customer} onDone={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}
