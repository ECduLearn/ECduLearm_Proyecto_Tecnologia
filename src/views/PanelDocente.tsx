import { useEffect, useState } from "react"
import {
  authController,
  aulasController,
  metricasController,
  type DbMetricasDocente,
  type ResumenAula,
} from "@/services/dbService"
import type { TeacherUser } from "@/models/types"
import PublicarAulaDialog from "@/components/PublicarAulaDialog"
import DetalleAulaDialog from "@/components/DetalleAulaDialog"
import AcuerdoDocenteDialog from "@/components/AcuerdoDocenteDialog"
import PortalIcon, { Brand } from "@/components/PortalIcon"

function saludoDelDia(): string {
  const hora = new Date().getHours()
  if (hora < 12) return "Buenos días"
  if (hora < 19) return "Buenas tardes"
  return "Buenas noches"
}

export default function PanelDocente({
  onExit,

  onCreateContent,

  onOpenPlanner,

  onOpenAdmin,

  onOpenReporte,

  onOpenAjustes,
}: {
  onExit: () => void

  onOpenAjustes: () => void

  onCreateContent: () => void

  onOpenPlanner: () => void

  onOpenAdmin?: () => void

  onOpenReporte?: () => void
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const [pinOpen, setPinOpen] = useState(false)

  const [acuerdoOpen, setAcuerdoOpen] = useState(false)

  // Estados UX: loading | active | empty | error

  const [uxState, setUxState] =
    useState<"loading" | "active" | "empty" | "error">("loading")

  const [metricas, setMetricas] = useState<DbMetricasDocente | null>(null)

  const [currentUser, setCurrentUser] = useState<TeacherUser | null>(() => authController.getCurrentUser())

  const [aulas, setAulas] = useState<ResumenAula[]>([])

  const [aulaAbierta, setAulaAbierta] = useState<ResumenAula | null>(null)

  const [actualizando, setActualizando] = useState(false)

  const loadDashboardData = async (silencioso = false) => {
    if (silencioso) setActualizando(true)
    else setUxState("loading")

    const [user, datos, misAulas] = await Promise.all([
      authController.restoreSession(),
      metricasController.getMetricasEnVivo(),
      aulasController.getMisAulas(),
    ])

    setCurrentUser(user)
    setMetricas(datos)
    setAulas(misAulas.aulas)
    setAulaAbierta((abierta) => (abierta ? misAulas.aulas.find((a) => a.id === abierta.id) ?? abierta : null))
    setActualizando(false)

    // La cuenta sin conexión no tiene métricas que leer: no es un error
    const fallo = misAulas.estado === "error" || (datos.isOffline && Boolean(user) && !user?.isDemo)
    setUxState(fallo ? "error" : misAulas.aulas.length === 0 ? "empty" : "active")
  }

  useEffect(() => {
    loadDashboardData()
  }, [])

  const irA = (id: string) => {
    setSidebarOpen(false)
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const teacherName = currentUser?.name ?? ""

  const sinConexion = Boolean(currentUser?.isDemo)

  const institutionName = currentUser?.institution ?? ""

  const veReporte = currentUser?.role === "coordinador" || currentUser?.role === "admin"

  return (
    <div className="ui-view min-h-screen bg-sand-50 text-sand-950 font-sans">
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-sand-950/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Cerrar navegación"
        />
      )}
      <aside
        className={`fixed top-[var(--barra-evaluador,0px)] bottom-0 left-0 z-50 flex w-72 flex-col overflow-y-auto bg-ink-950 p-4 text-white transition-transform lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-1">
          <Brand />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="grid size-11 place-items-center rounded-xl text-ink-100 hover:bg-white/10 lg:hidden"
            aria-label="Cerrar menú"
          >
            <PortalIcon name="x" />
          </button>
        </div>
        <nav className="mt-8 space-y-1" aria-label="Panel docente">
          <button
            type="button"
            onClick={() => irA("resumen")}
            aria-current="page"
            className="flex min-h-12 w-full items-center gap-3 rounded-lg border-l-2 border-hint-300 bg-white/10 px-3 text-left text-sm font-bold"
          >
            <PortalIcon name="grid" className="size-5 text-ink-300" />
            Resumen en vivo
          </button>
          <button
            type="button"
            onClick={() => irA("mis-clases")}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
          >
            <PortalIcon name="book" className="size-5" />
            Mis clases
          </button>
          <button
            type="button"
            onClick={onCreateContent}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
          >
            <PortalIcon name="sparkles" className="size-5" />
            Crear con IA
          </button>
          <button
            type="button"
            onClick={onOpenPlanner}
            className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
          >
            <PortalIcon name="book" className="size-5" />
            Planificador ERCA
          </button>
          {onOpenReporte && veReporte && (
            <button
              type="button"
              onClick={onOpenReporte}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
            >
              <PortalIcon name="chart" className="size-5" />
              Reporte institucional
            </button>
          )}
          {onOpenAdmin && currentUser?.role === "admin" && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-hint-400/40 bg-hint-950/40 px-3 text-left text-sm font-bold text-hint-300 hover:bg-hint-900/60 transition"
            >
              <PortalIcon name="shield" className="size-5 text-hint-400" />
              Panel Administración
            </button>
          )}
        </nav>
        <div className="mt-auto shrink-0 rounded-2xl border border-white/10 bg-white/10 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-ink-200">
            <PortalIcon name="shield" className="size-4" />
            Datos protegidos
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-100">
            Tus estudiantes son anónimos: aquí solo ves resultados del grupo.
            Cumplimos la LOPDP de Ecuador.
          </p>
        </div>
        {currentUser?.role === "docente" && (
          <button
            type="button"
            onClick={onOpenAjustes}
            className="mt-3 flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
          >
            <PortalIcon name="lock" className="size-5" />
            Ajustes
          </button>
        )}
        {currentUser?.role === "docente" && (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false)
              setAcuerdoOpen(true)
            }}
            className="flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink-100 hover:bg-white/10"
          >
            <PortalIcon name="shield" className="size-5" />
            Acuerdo de privacidad
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            await authController.logoutDocente()

            onExit()
          }}
          className={`${currentUser?.role === "docente" ? "" : "mt-3 "}flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink-100 hover:bg-white/10`}
        >
          <PortalIcon name="logout" className="size-5" />
          Cerrar sesión
        </button>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-30 border-b border-sand-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="grid size-11 shrink-0 place-items-center rounded-xl text-sand-600 hover:bg-sand-100 lg:hidden"
                aria-label="Abrir menú"
              >
                <PortalIcon name="menu" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink-950">
                  {institutionName}
                </p>
                <p className="truncate text-xs text-sand-500">
                  {teacherName} ·{" "}
                  {currentUser?.role === "admin" ? "Administración" : currentUser?.role === "coordinador" ? "Coordinación" : "Docente"}
                  {sinConexion && (
                    <span className="ml-1.5 rounded-full bg-hint-50 px-2 py-0.5 font-semibold text-hint-800 ring-1 ring-hint-200">
                      Sin conexión
                    </span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPinOpen(true)}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-ink-800 px-3 text-sm font-bold text-white hover:bg-ink-900 focus:outline-none focus:ring-4 focus:ring-ink-200 sm:px-5"
            >
              <PortalIcon name="link" className="size-4" />
              <span className="hidden sm:inline">
                Asignar a Clase (Generar PIN)
              </span>
              <span className="sm:hidden">Generar PIN</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
          <div id="resumen" className="scroll-mt-24 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-block size-2 rounded-full bg-ink-600 animate-pulse" />
                <p className="text-sm font-bold text-ink-700">
                  Panel del Docente y Coordinador
                </p>
              </div>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-sand-950">
                {saludoDelDia()}
                {teacherName ? `, ${teacherName.split(" ")[0]}` : ""}
              </h1>
              <p className="mt-2 text-sm text-sand-600">
                {sinConexion
                  ? "Estás trabajando sin conexión: lo que crees se guarda en este dispositivo."
                  : "Así van tus clases hoy."}
              </p>
            </div>
            <button
              type="button"
              onClick={onCreateContent}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-sand-300 bg-white px-4 text-sm font-bold text-sand-700 hover:bg-sand-100 focus:outline-none focus:ring-4 focus:ring-ink-100"
            >
              <PortalIcon name="sparkles" className="size-4 text-ink-700" />
              Crear ejercicio con IA
            </button>
          </div>

          {/* Estado de Error Suave */}
          {uxState === "error" && (
            <div
              className="mt-6 rounded-2xl border border-hint-300 bg-hint-50 p-4 text-hint-900 flex items-center justify-between gap-4"
              role="alert"
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">⚠️</span>
                <div>
                  <p className="text-sm font-bold">
                    No pudimos actualizar tus datos
                  </p>
                  <p className="text-xs text-hint-800">
                    Revisa tu conexión y vuelve a intentarlo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadDashboardData()}
                className="min-h-11 shrink-0 rounded-xl bg-hint-800 px-4 text-sm font-bold text-white hover:bg-hint-900"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* Métricas Rápidas: Estado Loading (Skeleton) vs Active */}
          <section
            className="ui-stagger mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            aria-label="Métricas rápidas"
          >
            {uxState === "loading"
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="animate-pulse rounded-2xl border border-sand-200 bg-white p-5 space-y-3"
                  >
                    <div className="h-3 w-24 bg-sand-200 rounded" />
                    <div className="h-8 w-16 bg-sand-300 rounded" />
                    <div className="h-2 w-32 bg-sand-200 rounded" />
                  </div>
                ))
              : [
                  {
                    label: "Estudiantes Conectados",

                    value: `${metricas?.estudiantesConectados ?? "—"}`,

                    detail: "alumnos activos anónimos",

                    icon: "users" as const,
                  },

                  {
                    label: "Tiempo Docente Ahorrado",

                    value: metricas ? `${metricas.horasAhorradasEstimadas} h` : "—",

                    detail: "vs. 45 min manuales por guía",

                    icon: "clock" as const,
                  },

                  {
                    label: "Resolución con Tutor IA",

                    value: metricas ? `${metricas.pctResueltosConAyuda} %` : "—",

                    detail: "completados sin regalar respuesta",

                    icon: "check" as const,
                  },

                  {
                    label: "Ejercicios y Guías PISA",

                    value: `${metricas?.ejerciciosGenerados ?? "—"}`,

                    detail: "creados y guardados",

                    icon: "chart" as const,
                  },
                ].map((metric) => (
                  <article
                    key={metric.label}
                    className="rounded-2xl border border-sand-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-sand-500">
                          {metric.label}
                        </p>
                        <p className="mt-3 text-3xl font-semibold text-sand-950">
                          {metric.value}
                        </p>
                        <p className="mt-1 text-xs text-sand-500">
                          {metric.detail}
                        </p>
                      </div>
                      <span className="grid size-10 place-items-center rounded-full bg-ink-100 text-ink-900">
                        <PortalIcon name={metric.icon} className="size-5" />
                      </span>
                    </div>
                  </article>
                ))}
          </section>

          <section className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
            <div id="mis-clases" className="scroll-mt-24 overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-200 p-5 sm:p-6">
                <div>
                  <h2 className="text-lg font-semibold text-sand-950">
                    Mis clases
                  </h2>
                  <p className="mt-1 text-sm text-sand-500">
                    Toca una clase para ver cómo avanza y copiar su PIN.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinOpen(true)}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-sand-300 px-4 text-sm font-bold text-sand-700 hover:bg-sand-50"
                >
                  <PortalIcon name="plus" className="size-4" />
                  Nueva sesión PIN
                </button>
              </div>

              {uxState === "loading" ? (
                <div className="space-y-3 p-5 sm:p-6" aria-busy="true">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-xl bg-sand-100" />
                  ))}
                </div>
              ) : aulas.length === 0 ? (
                <div className="p-8 text-center">
                  <span className="mx-auto grid size-12 place-items-center rounded-full bg-sand-100 text-sand-600">
                    <PortalIcon name="book" className="size-6" />
                  </span>
                  <h3 className="mt-3 text-base font-bold text-sand-950">
                    Todavía no tienes clases
                  </h3>
                  <p className="mt-1 text-xs text-sand-500 max-w-sm mx-auto">
                    Crea un ejercicio y publícalo con un PIN para que tus
                    estudiantes entren desde su celular.
                  </p>
                  <button
                    type="button"
                    onClick={onCreateContent}
                    className="mt-4 min-h-11 rounded-xl bg-ink-800 px-4 text-sm font-bold text-white hover:bg-ink-900"
                  >
                    Crear mi primer ejercicio
                  </button>
                </div>
              ) : (
                <ul className="ui-stagger divide-y divide-sand-200">
                  {aulas.map((aula) => (
                    <li key={aula.id}>
                      <button
                        type="button"
                        onClick={() => setAulaAbierta(aula)}
                        className="grid min-h-16 w-full gap-2 p-5 text-left transition hover:bg-sand-50 focus:outline-none focus-visible:bg-sand-50 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ink-100 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-4 sm:px-6"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-sand-900">{aula.titulo}</span>
                          <span className="mt-1 block font-mono text-xs tracking-widest text-sand-500">PIN {aula.pin}</span>
                        </span>
                        <span className="flex items-center gap-2 text-xs text-sand-600">
                          <PortalIcon name="users" className="size-4" />
                          {aula.enServidor ? `${aula.estudiantes} ${aula.estudiantes === 1 ? "estudiante" : "estudiantes"}` : "Solo en este dispositivo"}
                        </span>
                        <span className="flex items-center justify-between gap-3">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              aula.activa ? "bg-ink-100 text-ink-900" : "bg-sand-100 text-sand-600"
                            }`}
                          >
                            {aula.activa ? "Activa" : "Cerrada"}
                          </span>
                          <PortalIcon name="chevron" className="size-4 text-sand-400" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <aside className="space-y-5">
              <div className="rounded-2xl border border-hint-200 bg-hint-50 p-6 text-sand-900 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-widest text-hint-800">
                  Atención Pedagógica Requerida
                </p>
                <h2 className="mt-3 text-lg font-bold">
                  Paso con mayor bloqueo cognitivo
                </h2>
                <p className="mt-2 text-xl font-bold text-hint-950">
                  {metricas?.pasoBloqueoFrecuente || "Todavía no hay datos"}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-sand-700">
                  {metricas?.pasoBloqueoFrecuente
                    ? `${metricas.estudiantesBloqueados} ${metricas.estudiantesBloqueados === 1 ? "estudiante se trabó" : "estudiantes se trabaron"} en este paso (${metricas.pctBloqueo} % de los intentos).`
                    : "Cuando tus estudiantes marquen en qué parte se trabaron, aquí verás el paso que más cuesta."}
                </p>
                <button
                  type="button"
                  onClick={onCreateContent}
                  className="mt-5 min-h-11 w-full rounded-xl bg-ink-950 px-4 text-sm font-bold text-white hover:bg-ink-900"
                >
                  Generar refuerzo adaptativo con IA
                </button>
              </div>

              <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-bold text-sand-800">
                  <PortalIcon name="shield" className="size-5 text-ink-700" />
                  Métricas Agregadas y Éticas
                </div>
                <p className="mt-2 text-xs leading-relaxed text-sand-500">
                  Los datos describen patrones colectivos de razonamiento
                  lógico, jamás perfiles individuales ni datos identificables de
                  estudiantes.
                </p>
              </div>
            </aside>
          </section>
        </main>
      </div>

      {pinOpen && (
        <PublicarAulaDialog
          onClose={() => {
            setPinOpen(false)
            loadDashboardData(true)
          }}
          onIrAlAsistente={onCreateContent}
        />
      )}

      {acuerdoOpen && <AcuerdoDocenteDialog onClose={() => setAcuerdoOpen(false)} />}

      {aulaAbierta && (
        <DetalleAulaDialog
          aula={aulaAbierta}
          actualizando={actualizando}
          onActualizar={() => loadDashboardData(true)}
          onClose={() => setAulaAbierta(null)}
        />
      )}
    </div>
  )
}
