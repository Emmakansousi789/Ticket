import type { FastifyInstance } from "fastify";
import { LEGAL_ROUTES, renderLegalHtml, type LegalDoc } from "./legalPages.js";

/**
 * Public legal pages (Privacy Policy, Terms of Service) for the app's
 * account-creation flow and store-review links. Served through the same
 * /api rewrite as the rest of the API — see vercel.json. The Vercel headers
 * config already sends X-Content-Type-Options and X-Frame-Options on every
 * response; these handlers add explicit content types.
 */
export async function legalRoutes(app: FastifyInstance): Promise<void> {
  const docs: LegalDoc[] = ["privacy", "terms"];

  for (const doc of docs) {
    app.get(LEGAL_ROUTES[doc], (_request, reply) => {
      return reply
        .code(200)
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Cache-Control", "public, max-age=3600")
        .send(renderLegalHtml(doc));
    });
  }
}
