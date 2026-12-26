# Landing page assets

Trademarks belong to their owners; the marks identify the services the page names.

- `icons.svg`: Lucide icons (https://lucide.dev), ISC licence, generated from `lucide-static` 1.61.0; the pricing
  section's `building-2`, `user-round-plus`, `receipt`, `network` and `database`, and the Browser section's
  `waypoints`, `shield-check`, `bug`, `mail`, `pause` and `play`, are from the same release. The record's
  `chart-column` (the app's icon for Usage & cost) has the paths of `lucide-react` 0.574.0, the release the app uses.
- `brands.svg`: brand marks from `@lobehub/icons-static-svg` (MIT): claude, google, googlecloud, openai, ollama,
  vllm, lmstudio, openrouter, aws, qwen and gemini-color (1.104.0; `b-gemini`, Gemini's sparkle, as the web app
  draws it for Google's models, marks Antigravity in Bring your own agents); and `simple-icons` (CC0-1.0): apple,
  github, hetzner, digitalocean, docker, kubernetes, linux, vercel, cloudflare, terraform, pulumi, gitlab, bitbucket,
  gitea, ubuntu, opentofu, and for the footer's social links x, instagram, youtube, tiktok and discord (16.38.0) and
  linkedin (13.21.0, its last release: 14.0.0 removed it at Microsoft's request, simple-icons/simple-icons#11372). The
  footer draws these in the page's ink, black or white, as LinkedIn's brand guidelines require of its [in] logo in a
  row of social icons
  (https://brand.linkedin.com/in-logo); YouTube's play button is its monochrome icon, which YouTube offers for a
  panel of social links (https://developers.google.com/youtube/terms/branding-guidelines#youtube_icon), and TikTok's
  is its simplified Note, which TikTok gives in black for light grounds and in white for dark ones
  (https://www.tiktokbrandhub.com/visual-identity/logo/). Discord's mark may be black, white or Discord's Blurple
  (https://discord.com/branding): the footer draws it in the ink, and the community block above the footer white on a
  Blurple tile. The contact form and the app's More tab draw the same path inline (the server's contact page,
  `src/app/components/DiscordMark.tsx`).
  The web app draws the marks of the models' makers next to model names (`src/app/components/ModelMakerMark.tsx`),
  from `@lobehub/icons-static-svg` 1.104.0 (MIT): claude-color, openai, qwen-color, deepseek-color, kimi-color, zai,
  mistral-color, meta-color and gemini-color. Bring your own agents shows the agents' marks (Claude's for Claude
  Code, OpenAI's for Codex, Gemini's for Antigravity) only next to their names, never with Octomerge's or Otti
  Connect's marks, and says beside them that they are their owners' trademarks and that the makers aren't affiliated.
- `open-llm-router.png`, `open-llm-router-2x.png`, `open-llm-router-3x.png`: the Open LLM Router mark, from Open LLM
  Router's own 512 px logo, at 16 px and at 32 and 48 px for 2x and 3x screens. The landing page no longer shows it;
  the app's onboarding shows the 16 px file (`src/app/onboarding/steps/ModelsStep.tsx`).
- Otti Connect's mark, inline in `landing.html`: our own, the drawing of
  `packages/r5d-connector/assets/otti-connect-mark.svg` (Otti, whose arms end in sockets).
- `octomerge-favicon.svg`: Otti, the Octomerge mark, in its small cut for 16 to 40 px; the same file as
  `styles/logos/logo.svg`.
- `browser-gallery/`: the posters of the Browser films, which the landing page and the app's setup checklist show
  (the films themselves are on media.octomerge.dev, `src/landing/browser-gallery.ts`): our own, rendered with
  Remotion (https://www.remotion.dev, its free licence for companies of up to three people). They draw the page's
  fonts and Lucide icons (ISC, `lucide-react` 0.553.0) and invented sites only; no third party's marks.
- `link-preview.jpg`: the public site's link preview (`og:image`), our own: a frame of the launch films' 3D tour
  (Blender), with the wordmark and the tour's line set in the page's Inter. Its hosts are labelled AWS, Google Cloud
  and Hetzner in plain type; no third party's marks.

The fonts and their licence are in `../fonts/LICENSE.md`.
