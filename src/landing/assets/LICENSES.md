# Landing page assets

Trademarks belong to their owners; the marks identify the services the page names.

- `icons.svg`: Lucide icons (https://lucide.dev), ISC licence, from `lucide-static` 1.61.0 and `lucide-react` 0.574.0, the
  release the app uses. `grid`, for Windows, is Lucide's `grid-2x2`.
- `brands.svg`: brand marks from `@lobehub/icons-static-svg` (MIT): claude, google, openai and gemini-color (1.104.0;
  `b-gemini`, Gemini's sparkle, as the web app draws it for Google's models, marks Antigravity); and `simple-icons`
  (CC0-1.0): apple, github, linux, and for the footer's social links x, youtube, tiktok and discord (16.38.0) and
  linkedin (13.21.0, its last release: 14.0.0 removed it at Microsoft's request, simple-icons/simple-icons#11372). The
  footer draws these in the page's ink, black or white, as LinkedIn's brand guidelines require of its [in] logo in a
  row of social icons
  (https://brand.linkedin.com/in-logo); YouTube's play button is its monochrome icon, which YouTube offers for a
  panel of social links (https://developers.google.com/youtube/terms/branding-guidelines#youtube_icon), and TikTok's
  is its simplified Note, which TikTok gives in black for light grounds and in white for dark ones
  (https://www.tiktokbrandhub.com/visual-identity/logo/). Discord's mark may be black, white or Discord's Blurple
  (https://discord.com/branding): the footer draws it in the ink, and the front page's last section in Blurple. The
  contact form and the app's sidebar draw the same path inline (the server's contact page,
  `src/app/components/DiscordMark.tsx`).
  The web app draws the marks of the models' makers next to model names (`src/app/components/ModelMakerMark.tsx`),
  from `@lobehub/icons-static-svg` 1.104.0 (MIT): claude-color, openai, qwen-color, deepseek-color, kimi-color, zai,
  mistral-color, meta-color and gemini-color. The pictures show the agents' marks (Claude's for Claude Code, OpenAI's for
  Codex, Gemini's for Antigravity) only next to their names, never with Octomerge's or Octomerge Connect's marks, and
  every page's footer says that they are their owners' trademarks and that the makers aren't affiliated.
- `octomerge-favicon.svg`: Otti, the Octomerge mark, in its small cut for 16 to 40 px; the same file as
  `styles/logos/logo.svg`.
- `browser-gallery/`: the posters of the Browser films, which the landing page and the app's setup checklist show
  (the films themselves are on media.octomerge.dev, `src/landing/browser-gallery.ts`): our own, rendered with
  Remotion (https://www.remotion.dev, its free licence for companies of up to three people). They draw the page's
  fonts and Lucide icons (ISC, `lucide-react` 0.553.0) and invented sites only; no third party's marks.
- `link-preview.jpg`: the public site's link preview (`og:image`), our own: Otti from the launch films' 3D tour
  (Blender), beside the wordmark and the front page's headline in the page's Inter. No third party's marks.

The fonts and their licence are in `../fonts/LICENSE.md`.
