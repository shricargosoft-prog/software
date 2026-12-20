import Link from 'next/link';
import { COMPANY } from '@/lib/company';

export const metadata = { title: 'Open', robots: { index: false } };

// The installed app opens here. Someone who has logged in on this device goes to their own login
// (or straight in, when the app was only refreshed); everybody else gets the website with the Track box.
const GO = `(function(){var to='/';try{sessionStorage.setItem('sx-loaded','1');var t=localStorage.getItem('sec_type');if(/^(admin|branch|client)$/.test(t))to=sessionStorage.getItem('sec_tab')==='1'?(t==='client'?'/party':'/dashboard'):'/login/'+t}catch(e){}location.replace(to)})()`;

export default function Start() {
  return (
    <main className="start-page">
      <script dangerouslySetInnerHTML={{ __html: GO }} />
      <Link href="/">{COMPANY.name}</Link>
    </main>
  );
}
