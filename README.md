# shrestharajat.com

Static hub page. No framework, no build step. Preview: `python3 -m http.server`.

**Add a project:** add one object to `PROJECTS` in `main.js`.

**Map goes live:** set `MAP_LIVE = true` in `main.js` (removes the badge, embeds the map).

**Deploy (GitHub Pages):**
1. First move the blog to `blog.shrestharajat.com`; it currently holds the apex, and `404.html` redirects there.
2. Push to a repo, then Settings > Pages > deploy from `main`, root.
3. Set the custom domain to `shrestharajat.com` and enforce HTTPS.
