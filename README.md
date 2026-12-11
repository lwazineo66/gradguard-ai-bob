# GradGuard AI

GradGuard AI helps students review degree progress and plan future semesters. It combines academic record parsing with a prerequisite-aware course roadmap and workload guidance. Use it as a planning aid, not as a substitute for official academic advising.

## Features

- Upload a degree audit or unofficial transcript PDF for course/status extraction.
- Review completed, in-progress, and remaining courses.
- Generate a semester roadmap using prerequisites, course offerings, workload, and semester-mode limits.
- Adjust course availability, pin or move courses, and add custom courses.
- Ask the on-screen AI guide questions about the loaded plan.

## Requirements

- Node.js 20.19 or later
- npm
- A Google Gemini API key for AI parsing and the AI guide

Optional integrations:

- IBM watsonx credentials for model failover: `IBM_WATSONX_API_KEY` and `IBM_WATSONX_PROJECT_ID`; `IBM_WATSONX_URL` may override the default endpoint.
- A Docling service URL via `DOCLING_SERVE_URL`; by default the parser checks `http://localhost:5001`.

## Getting started

Install dependencies:

```bash
npm install
```

Create `.env.local` in the project root and add your Gemini key:

```env
GEMINI_API_KEY=your_gemini_api_key
```

Add the optional integration variables only if you use those services. Never commit API keys.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Validation

Run the TypeScript check:

```bash
npx tsc --noEmit
```

## Environment-file safety

`.gitignore` excludes `.env*`, including `.env.local`. Verify locally with:

```bash
git check-ignore -v .env.local
```

## Project layout

- `app/` - Next.js application and API routes
- `data/` - sample student plans used by the app
- `lib/` - scheduling logic and shared types
- `public/` - static assets
