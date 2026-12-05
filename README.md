# MediaClip dashboard

The MediaClip web app: sign in, connect YouTube, paste a link or upload a video, watch progress, preview and download clips.

- `src/app.js`: the app (plain JavaScript, Neon Auth for sign in, talks to the MediaClip API on Neon Functions)
- `src/index.html`: page shell and styles
- `build.mjs`: bundles everything into one `dist/index.html`

`npm ci && node build.mjs`, then open `dist/index.html` from a local web server.
Pushing to `main` deploys it to GitHub Pages.
