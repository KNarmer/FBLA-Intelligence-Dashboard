# CRHS FBLA Officer Portal: Next-Level Launch Plan

## 1. Lock Down Access

- Replace test-mode email login with a real Google Identity client ID in `auth.js`.
- Keep `EMAIL_ROLE_MAP` as the only allowlist while the site is static.
- Set every normal officer account to `canSwitchViews: false`.
- Keep only one private test/admin email with `canSwitchViews: true`.
- Revoke access by setting `active: false` on the officer's email.

## 2. Make It Harder for Members to Discover

- Do not link the portal from public chapter pages, Instagram bios, Linktree, QR codes, or member-facing docs.
- Host it under a non-obvious internal route such as `/officer-portal/` instead of the homepage.
- Add a `robots.txt` file with `Disallow: /` before deployment.
- Add `<meta name="robots" content="noindex, nofollow">` to private pages.
- Use a custom domain or subdomain that only officers receive directly.

## 3. Upgrade Beyond Static Security

Static front-end allowlists are useful for an MVP, but determined users can inspect client code. For a truly private officer portal:

- Move auth enforcement to a backend or edge middleware.
- Use Google OAuth server-side verification.
- Store role mappings in a protected database or environment config.
- Require session cookies or signed tokens before serving dashboard files.
- Consider Firebase Auth + Firestore, Supabase Auth + Row Level Security, or Cloudflare Access for the first real deployment.

## 4. Clean Up Data Storage

- Keep localStorage for quick officer drafts and offline testing.
- Export/import localStorage JSON so officer data can be backed up.
- Move approvals, beacons, finance entries, minutes, and role tasks to a cloud database when multiple officers need shared real-time data.
- Keep CSV imports for historical events until the chapter has a cleaner Google Sheets workflow.

## 5. Make the Officer Experience Feel Finished

- Add a CRHS FBLA visual identity pass: logo, officer portal favicon, and a concise private-login welcome screen.
- Add empty-state examples to every role tab.
- Add export buttons for approvals, tasks, minutes, awards, birthdays, and beacons.
- Add one-page officer onboarding docs inside each role folder.
- Add a "last updated by" field to shared records.

## 6. Publishability Checklist

- Test every role with a real allowlisted email.
- Test one revoked email.
- Test one unauthorized email.
- Test mobile layout for login, workspace tabs, finance, and reports.
- Run a browser smoke test after every major change.
- Compress assets and remove unused copy.
- Add a deployment README with hosting instructions.

## 7. Best Officer-Only Deployment Options

- Fastest MVP: Netlify/Vercel static site with no public links, `robots.txt`, real Google sign-in, and hardcoded officer allowlist.
- Better privacy: Cloudflare Pages behind Cloudflare Access restricted to approved Google emails.
- Best long-term: Firebase Hosting + Firebase Auth + Firestore security rules for role-based reads and writes.
