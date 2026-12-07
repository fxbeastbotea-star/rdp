# AIan AI — Manus-style AI workspace starter

## Included
- Responsive dark dashboard inspired by the supplied reference.
- Task modes: general assistant, website, slides, research and video planning.
- Chat backend using the OpenAI Responses API.
- Text-file and image attachments (image analysis is sent to the model).
- Recent task history stored in the browser.
- Vercel deployment configuration.

## Deploy free with Vercel
1. Create a GitHub account and a new repository named `aian-ai`.
2. Extract this ZIP and upload the contents of the `aian_ai` folder to the repository root.
3. Import that repository into Vercel (https://vercel.com) and deploy.
4. In Vercel, open Project → Settings → Environment Variables.
5. Add `OPENAI_API_KEY` with your secret OpenAI API key. Do NOT put the key in `public/index.html`, GitHub, or any browser code.
6. Optionally add `OPENAI_MODEL` (default: `gpt-6.2-astra`) if you want to select a different model available to your API account.
7. Redeploy after adding environment variables.

## Local preview
The frontend can be previewed by serving the `public` folder with any static server. The AI endpoint requires the Vercel serverless function runtime and a configured API key.

## Important scope notes
This is a functional starter, not a complete clone of Manus. The AI chat and text/image input are wired to OpenAI. The Websites, Slides, Video, Automations, Computers, Plugins, Library and Projects areas are currently starter UI/task modes; this package does not yet include real browser/computer control, user accounts, persistent cloud storage, slide/video rendering, or autonomous multi-step tool execution. Add those capabilities in later development stages.

## Security
- Keep API credentials in server-side environment variables.
- Add authentication, rate limiting, usage quotas and abuse monitoring before opening the app publicly.
- OpenAI API usage is billed separately from Vercel hosting and may incur charges.
