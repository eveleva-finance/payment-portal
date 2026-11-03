'use client';

import { useState } from 'react';
import LoginForm from './LoginForm';
import RequesterQuickSignIn from './RequesterQuickSignIn';

type Tab = 'invoice' | 'staff';

// One form at a time: requesters (test mode) get the email-only box,
// everyone with a role signs in with their password.
export default function LoginTabs() {
  const [tab, setTab] = useState<Tab>('invoice');

  return (
    <>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'invoice'} className={tab === 'invoice' ? 'active' : ''} onClick={() => setTab('invoice')}>
          Submit an invoice
        </button>
        <button type="button" role="tab" aria-selected={tab === 'staff'} className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>
          Staff sign-in
        </button>
      </div>
      <section className="panel panel-form">
        {tab === 'invoice' ? (
          <>
            <p className="hint">
              Just your email — no invitation or password. You can upload invoices and follow their status. (Test mode —
              anyone can use this.)
            </p>
            <RequesterQuickSignIn />
          </>
        ) : (
          <>
            <p className="hint">For approvers and admins — sign in with the password you chose from your invitation.</p>
            <LoginForm />
          </>
        )}
      </section>
    </>
  );
}
