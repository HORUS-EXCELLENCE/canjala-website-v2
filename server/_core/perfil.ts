import express, { type Express } from "express";
import path from "path";

// Static profile-photo frame page (client/public/perfil, copied to dist/public/perfil on build).
// Served before the SPA so its own CSP applies and missing assets return 404 instead of index.html.
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cache-Control": "no-cache",
};

export function registerPerfilRoutes(app: Express) {
  const root =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "client", "public", "perfil")
      : path.resolve(import.meta.dirname, "public", "perfil");

  // /perfil -> /perfil/ so the page's relative asset paths resolve.
  app.use((req, res, next) => {
    if (req.path === "/perfil" && (req.method === "GET" || req.method === "HEAD")) {
      const query = req.originalUrl.slice(req.originalUrl.indexOf("/perfil") + 7);
      return res.redirect(301, "/perfil/" + query);
    }
    next();
  });

  app.use(
    "/perfil",
    (_req, res, next) => {
      res.set(SECURITY_HEADERS);
      next();
    },
    express.static(root, { redirect: false, index: "index.html" }),
    (_req, res) => {
      res.status(404).type("text/plain").send("Not found");
    }
  );
}
