'use client';

import { useState } from 'react';

export interface LoginLinkInfo {
  loginUrl: string;
  purpose: 'INVITE' | 'RESET';
  emailed: boolean;
  emailError: string | null;
}

export default function LoginLinkBox({ info }: { info: LoginLinkInfo }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(info.loginUrl);
    setCopied(true);
  }

  const what = info.purpose === 'INVITE' ? 'Invitation' : 'Password reset link';
  return (
    <div className={`notice ${info.emailed ? 'notice-good' : 'notice-warn'}`}>
      {info.emailed
        ? `${what} emailed. If it doesn't arrive, send them this link yourself:`
        : `Email not sent — ${info.emailError} Send them this link yourself:`}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input type="text" readOnly value={info.loginUrl} onFocus={(e) => e.currentTarget.select()} className="mono" />
        <button type="button" className="secondary" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p>
        {info.purpose === 'INVITE'
          ? 'Valid for 7 days. Opening it lets them choose a password and accept the invitation — don’t open it yourself in this browser.'
          : 'Valid for 1 hour. Opening it lets them choose a new password.'}{' '}
        Any earlier link for this user no longer works.
      </p>
    </div>
  );
}
