import { redirect } from 'next/navigation'

// Accounts now live in settings; this keeps old links and bookmarks working
export default function AccountsPage() {
  redirect('/dashboard?profile=accounts')
}
