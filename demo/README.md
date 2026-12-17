# iPad demo (branch `jan4-demo` only)

A practice copy of the app for trying things on a real iPad. Made-up athletes ("Athlete 01"), no login,
nothing connected. **Never merge this branch.** The release is `jan4-ready`, which has none of these files.

- Build: `npx vite build --config demo/vite.config.js` makes `dist-demo/`. `npm run build` is unchanged.
- Check: serve it (`npx vite preview --config demo/vite.config.js --port 4190`), then
  `node demo/check.mjs http://127.0.0.1:4190`. It also takes a web address.

How it is kept apart:

1. `src/supabaseClient.js` is swapped for `demo/supabaseClient.js`, which answers from this browser's storage
   (`backend.js`). The live database's address and key are not in the files; the build fails if they appear.
2. The browser is told to allow no other site (CSP), and `guard.inline.js` blocks it in script as well.
3. It lives on its own web address, so its storage and offline copy are separate from the app's.
4. The build refuses to run for `main` or for the live app, and the page refuses to open on the live address.

Not simulated: sign-in and access rules, live updates between devices, Plyomat sync, sportsYou, Help pictures,
real Wi-Fi speed, and the database's own checks on bad values.
