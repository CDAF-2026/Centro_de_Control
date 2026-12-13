import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

// `/registro` es la página pública del QR (1-oct-2026): sin sesión a propósito.
// Lo que escribe pasa por server actions que validan y llaman RPC de solo service_role.
// `/carta` es la carta de la cafetería que abre el QR del club (20-nov-2026):
// también sin sesión. Lee y registra el pedido desde el servidor; el panel que la
// administra es `/cafeteria`, que sí exige sesión.
// `/api/preinscripciones` recibe la hoja del formulario de preinscripción (dic-2026):
// la llama un script de Google, no una persona. Exige su secreto en cada llamada.
const PUBLIC_PATHS = ["/", "/login", "/styleguide", "/auth", "/registro", "/carta", "/api/preinscripciones"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Refresca la sesión de Supabase en cada request, propaga cookies y redirige
 * a /login cuando se accede a una ruta protegida sin sesión.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANTE: no ejecutar lógica entre createServerClient y getUser.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
