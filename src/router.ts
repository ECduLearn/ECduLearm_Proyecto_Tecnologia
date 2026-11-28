import { useCallback, useEffect, useState } from "react"

export type AppView = "landing" | "portal" | "student" | "dashboard" | "planner" | "simulator" | "chat" | "editor" | "admin" | "restablecer" | "reporte" | "crear-clave" | "acuerdo" | "ajustes"

export const VIEW_PATHS: Record<AppView, string> = {
  landing: "/",

  portal: "/portal",

  student: "/estudiante",

  dashboard: "/docente",

  chat: "/chat",

  planner: "/planificador",

  simulator: "/simulador",

  editor: "/editor",

  admin: "/admin",
  restablecer: "/restablecer",
  "crear-clave": "/crear-clave",
  acuerdo: "/acuerdo",
  ajustes: "/ajustes",
  reporte: "/reporte",
}

export const VIEW_TITLES: Record<AppView, string> = {
  landing: "ECduLearn · Ejercicios tipo PISA y un tutor que hace pensar",

  portal: "Portal de Acceso | ECduLearn",

  student: "Aula Virtual & Tutor Socrático | ECduLearn",

  dashboard: "Panel de Gestión Docente | ECduLearn",

  chat: "Generador de Problemas PISA | ECduLearn",

  planner: "Planificador Curricular ERCA | ECduLearn",

  simulator: "Simulador de Admisión Universitaria | ECduLearn",

  editor: "Editor de Ejercicio | ECduLearn",

  admin: "Panel de Administración y Control de Usuarios | ECduLearn",
  restablecer: "Crear contraseña nueva | ECduLearn",
  "crear-clave": "Crea tu contraseña | ECduLearn",
  ajustes: "Ajustes | ECduLearn",
  acuerdo: "Antes de empezar | ECduLearn",
  reporte: "Reporte institucional | ECduLearn",
}

/**
 * Detecta el prefijo base de la aplicación (para GitHub Pages u otros subdirectorios).
 */

export function getBasePrefix(): string {
  if (typeof window === "undefined") return ""

  // 1. Si Vite definió import.meta.env.BASE_URL distinta de "./" y "/"

  const envBase = import.meta.env.BASE_URL

  if (envBase && envBase !== "./" && envBase !== "/") {
    return envBase.replace(/\/+$/, "")
  }

  // 2. Auto-detección en GitHub Pages (ej. /ECduLearn_Proyecto_Tecnologia)

  const pathname = window.location.pathname

  const segments = pathname.split("/").filter(Boolean)

  if (window.location.hostname.endsWith("github.io") && segments.length > 0) {
    return `/${segments[0]}`
  }

  return ""
}

/**
 * Normaliza y resuelve la vista de la aplicación según la ruta amigable de la URL.
 */

export function getViewFromPath(pathname: string): AppView {
  if (!pathname) return "landing"

  const basePrefix = getBasePrefix()

  let clean = pathname.toLowerCase()

  // Si la ruta contiene el prefijo base del repo en GitHub Pages, removerlo para evaluar la vista

  if (basePrefix && clean.startsWith(basePrefix.toLowerCase())) {
    clean = clean.slice(basePrefix.length)
  }

  // Normalizar ruta: minúsculas, sin barra final repetida

  clean = clean.replace(/\/+$/, "") || "/"

  switch (clean) {
    case "/":

    case "/landing":

    case "/inicio":
      return "landing"

    case "/portal":

    case "/acceso":

    case "/login":
      return "portal"

    case "/estudiante":

    case "/aula":

    case "/student":

    case "/zona-estudiante":
      return "student"

    case "/docente":

    case "/panel":

    case "/dashboard":

    case "/panel-docente":
      return "dashboard"

    case "/chat":

    case "/generador":

    case "/docente/chat":

    case "/ia":
      return "chat"

    case "/planificador":

    case "/planner":

    case "/docente/planificador":

    case "/planificacion":
      return "planner"

    case "/simulador":

    case "/admision":

    case "/simulator":
      return "simulator"

    case "/editor":
      return "editor"

    case "/reporte":
      return "reporte"

    case "/restablecer":
      return "restablecer"

    case "/crear-clave":
      return "crear-clave"

    case "/acuerdo":
      return "acuerdo"

    case "/ajustes":
      return "ajustes"

    case "/admin":

    case "/administracion":

    case "/gestion-usuarios":

    case "/usuarios":
      return "admin"

    default:
      return "landing"
  }
}

/**
 * Obtiene la URL canónica (Friendly URL) para una vista específica,
 * incluyendo el prefijo base si está presente.
 */

export function getPathForView(view: AppView): string {
  const basePrefix = getBasePrefix()

  const path = VIEW_PATHS[view] || "/"

  if (!basePrefix) return path

  return path === "/" ? `${basePrefix}/` : `${basePrefix}${path}`
}

/**
 * Hook para la gestión de rutas amigables en el cliente (SPA Friendly URLs)
 * con sincronización con HTML5 History API y control de eventos popstate.
 */

export function useAppRouter() {
  const [view, setViewState] = useState<AppView>(() => {
    if (typeof window !== "undefined") {
      return getViewFromPath(window.location.pathname)
    }

    return "landing"
  })

  const navigateTo = useCallback(
    (next: AppView | string, options?: { replace?: boolean }) => {
      // Si se pasa un path directo como "/portal" o "/estudiante", resolver la vista correspondiente

      const targetView: AppView =
        typeof next === "string" && next in VIEW_PATHS
          ? next as AppView
          : typeof next === "string" &&
              (next.startsWith("/") || next.includes("/"))
            ? getViewFromPath(next)
            : next as AppView

      const targetPath = getPathForView(targetView)

      if (typeof window !== "undefined") {
        if (window.location.pathname !== targetPath) {
          if (options?.replace) {
            window.history.replaceState({ view: targetView }, "", targetPath)
          } else {
            window.history.pushState({ view: targetView }, "", targetPath)
          }
        }

        // Actualizar título de la pestaña del navegador

        document.title = VIEW_TITLES[targetView] || "ECduLearn"

        // Scroll al tope al navegar

        window.scrollTo({ top: 0, behavior: "instant" })
      }

      setViewState(targetView)
    },

    [],
  )

  useEffect(() => {
    if (typeof window === "undefined") return

    // Sincronización inicial

    const initialView = getViewFromPath(window.location.pathname)

    setViewState(initialView)

    document.title = VIEW_TITLES[initialView] || "ECduLearn"

    // Si la ruta escrita fue un alias como /acceso o le falta el trailing slash al prefijo base,

    // normalizar a la URL canónica respetando el basePrefix

    const canonical = getPathForView(initialView)

    if (window.location.pathname !== canonical) {
      const isBaseRoot =
        !getBasePrefix() &&
        (window.location.pathname === "/" || window.location.pathname === "")

      if (!isBaseRoot) {
        window.history.replaceState({ view: initialView }, "", canonical)
      }
    }

    // Escuchar botones de Atrás y Adelante del navegador

    const handlePopState = () => {
      const currentView = getViewFromPath(window.location.pathname)

      setViewState(currentView)

      document.title = VIEW_TITLES[currentView] || "ECduLearn"

      window.scrollTo({ top: 0, behavior: "instant" })
    }

    window.addEventListener("popstate", handlePopState)

    return () => window.removeEventListener("popstate", handlePopState)
  }, [])

  return {
    view,

    setView: navigateTo,

    navigateTo,
  }
}
