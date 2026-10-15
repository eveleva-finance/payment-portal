'use client';

import { useState } from 'react';

export interface LoginLinkInfo {
  loginUrl: string;
  emailed: boolean;
  emailError: string | null;
}

export default function LoginLinkBox({ info }: { info: LoginLinkInfo }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(info.loginUrl);
    setCopied(true);
  }

  return (
    <div className={`notice ${info.emailed ? 'notice-good' : 'notice-warn'}`}>
      {info.emailed ? 'Login link emailed. You can also send it yourself:' : `Email not sent — ${info.emailError} Send this link yourself:`}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input type="text" readOnly value={info.loginUrl} onFocus={(e) => e.currentTarget.select()} className="mono" />
        <button type="button" className="secondary" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p>One-time link, valid for 15 minutes.</p>
    </div>
  );
}
