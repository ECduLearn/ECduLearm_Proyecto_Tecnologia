// Entrada del Worker de Cloudflare. Reutiliza las mismas funciones de api/ que sirve `pnpm dev`:
// con nodejs_compat, process.env recibe los secretos del Worker y el código no cambia.
import { GET as aiGet, POST as aiPost } from "../api/ai";
import { POST as usuariosPost } from "../api/usuarios";

type Handler = (request: Request) => Response | Promise<Response>;

const RUTAS_API: Record<string, Partial<Record<string, Handler>>> = {
  "/api/ai": { GET: () => aiGet(), POST: aiPost },
  "/api/usuarios": { POST: usuariosPost },
};

const KEEP_ALIVE_TIMEOUT_MS = 10_000;

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function atenderApi(request: Request, pathname: string): Promise<Response> {
  const rutas = RUTAS_API[pathname.replace(/\/+$/, "")];
  if (!rutas) return json(404, { error: "not_found" });

  const handler = rutas[request.method];
  if (!handler) return json(405, { error: "method_not_allowed" }, { Allow: Object.keys(rutas).join(", ") });

  try {
    return await handler(request);
  } catch (error) {
    // Sin el cuerpo de la petición: puede traer texto de un estudiante
    console.error("api_error", pathname, error instanceof Error ? error.name : "unknown");
    return json(500, { error: "internal_error" });
  }
}

function esNavegacion(request: Request): boolean {
  return (
    request.headers.get("sec-fetch-mode") === "navigate" ||
    (request.headers.get("accept") ?? "").includes("text/html")
  );
}

// Una lectura mínima por PostgREST cuenta como actividad y evita la pausa del plan gratuito
async function mantenerSupabaseActivo(env: Env): Promise<void> {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const clave = env.SUPABASE_ANON_KEY?.trim();
  if (!url || !clave) {
    console.warn("keep_alive_sin_configurar");
    return;
  }

  const respuesta = await fetch(`${url}/rest/v1/asignaturas?select=id&limit=1`, {
    headers: { apikey: clave },
    signal: AbortSignal.timeout(KEEP_ALIVE_TIMEOUT_MS),
  });
  // Lanzar marca la ejecución del cron como fallida en el panel de Cloudflare
  if (!respuesta.ok) throw new Error(`keep_alive_http_${respuesta.status}`);
  console.log("keep_alive_ok");
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) return atenderApi(request, pathname);

    // Aquí solo llegan rutas que no existen en dist/. Las navegaciones reciben index.html (SPA);
    // un script o una imagen inexistente recibe 404 en lugar de HTML con tipo equivocado.
    if (esNavegacion(request)) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  },

  async scheduled(_controller, env) {
    await mantenerSupabaseActivo(env);
  },
} satisfies ExportedHandler<Env>;
