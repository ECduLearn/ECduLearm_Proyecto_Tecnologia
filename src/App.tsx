import { ReactNode, Suspense, lazy, useEffect, useState } from "react";
import LandingPage from "./views/LandingPage";
import { BarraDesarrollo, BotonDesarrollo } from "./components/BarraDesarrollo";

// Vistas con carga diferida: la landing no descarga el código del portal, el panel ni la zona del estudiante
const cargarPortal = () => import("./views/PortalAcceso");
const cargarZonaEstudiante = () => import("./views/ZonaEstudiante");
const PortalAcceso = lazy(cargarPortal);
const PanelDocente = lazy(() => import("./views/PanelDocente"));
const ZonaEstudiante = lazy(cargarZonaEstudiante);
const PlanificadorErca = lazy(() => import("./views/PlanificadorErca"));
const AdmissionSimulator = lazy(() => import("./views/SimuladorAdmision"));
const AsistenteDocente = lazy(() => import("./views/AsistenteDocente"));
const EditorGuia = lazy(() => import("./views/EditorGuia"));
const ReporteInstitucional = lazy(() => import("./views/ReporteInstitucional"));
const RestablecerClave = lazy(() => import("./views/RestablecerClave"));
const CrearClave = lazy(() => import("./views/CrearClave"));
const AcuerdoDocente = lazy(() => import("./views/AcuerdoDocente"));
const AjustesDocente = lazy(() => import("./views/AjustesDocente"));
const PanelAdministracion = lazy(() => import("./views/PanelAdministracion"));
// Las guardas usan dbService: se cargan junto con la vista protegida, no con la landing
const RutaDocente = lazy(() => import("./components/RutasProtegidas").then((m) => ({ default: m.RutaDocente })));
const RutaEstudiante = lazy(() => import("./components/RutasProtegidas").then((m) => ({ default: m.RutaEstudiante })));
import { AppView, useAppRouter } from "./router";
export type { AppView } from "./router";

const VISTAS_DOCENTE: AppView[] = ["dashboard", "chat", "editor", "planner", "reporte", "ajustes", "admin"];
const VISTAS_ESTUDIANTE: AppView[] = ["student", "simulator"];

function App() {
  // Con la landing ya pintada y el navegador libre, se precargan los siguientes pasos habituales
  useEffect(() => {
    const precargar = () => {
      cargarPortal()
      cargarZonaEstudiante()
    }
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(precargar, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(precargar, 1500)
    return () => clearTimeout(id)
  }, [])

  const { view, setView } = useAppRouter()
  // «Entrar como docente» abre el portal con el inicio de sesión ya desplegado
  const [loginDocente, setLoginDocente] = useState(false)

  if (view === "landing") {
    return (
      <LandingPage
        onEnterApp={() => {
          setLoginDocente(false)
          setView("portal")
        }}
        onTeacherLogin={() => {
          setLoginDocente(true)
          setView("portal")
        }}
        onStudentEnter={(pin) => {
          if (pin) localStorage.setItem("ecdulearm_active_pin", pin)
          setView("student")
        }}
      />
    )
  }

  if (view === "restablecer") {
    return (
      <RestablecerClave
        onIrAlPortal={() => setView("portal")}
        onPrimerIngreso={(usuario) => setView(usuario.debeAceptarAcuerdo ? "acuerdo" : "crear-clave", { replace: true })}
      />
    )
  }

  if (view === "acuerdo") {
    return <AcuerdoDocente onAceptado={() => setView("crear-clave", { replace: true })} onSalir={() => setView("portal")} />
  }

  if (view === "crear-clave") {
    return (
      <CrearClave
        onListo={(esAdmin) => setView(esAdmin ? "admin" : "dashboard")}
        onAcuerdo={() => setView("acuerdo", { replace: true })}
        onSalir={() => setView("portal")}
      />
    )
  }

  let contenido: ReactNode
  switch (view) {
    case "portal":
      contenido = (
        <PortalAcceso
          onStudentEnter={() => setView("student")}
          onTeacherEnter={() => setView("dashboard")}
          onAdminEnter={() => setView("admin")}
          onCambiarClave={() => setView("crear-clave")}
          onBackToLanding={() => setView("landing")}
          initialLoginOpen={loginDocente}
        />
      )
      break
    case "student":
      contenido = <ZonaEstudiante onExit={() => setView("landing")} onSimulator={() => setView("simulator")} />
      break
    case "simulator":
      contenido = <AdmissionSimulator onBack={() => setView("student")} />
      break
    case "dashboard":
      contenido = (
        <PanelDocente
          onExit={() => setView("portal")}
          onCreateContent={() => setView("chat")}
          onOpenPlanner={() => setView("planner")}
          onOpenAdmin={() => setView("admin")}
          onOpenReporte={() => setView("reporte")}
          onOpenAjustes={() => setView("ajustes")}
        />
      )
      break
    case "reporte":
      contenido = <ReporteInstitucional onVolver={() => setView("dashboard")} />
      break
    case "ajustes":
      contenido = <AjustesDocente onVolver={() => setView("dashboard")} />
      break
    case "planner":
      contenido = <PlanificadorErca onBack={() => setView("dashboard")} />
      break
    case "editor":
      contenido = <EditorGuia onBack={() => setView("chat")} />
      break
    case "admin":
      contenido = (
        <PanelAdministracion
          onExit={() => setView("portal")}
          onNavigateTeacher={() => setView("dashboard")}
          onNavigateLanding={() => setView("landing")}
        />
      )
      break
    default:
      contenido = <AsistenteDocente setView={setView} />
  }

  if (VISTAS_DOCENTE.includes(view)) {
    contenido = (
      <Suspense fallback={null}>
        <RutaDocente onSinSesion={() => setView("portal")} onCambiarClave={() => setView("crear-clave")}>{contenido}</RutaDocente>
      </Suspense>
    )
  } else if (VISTAS_ESTUDIANTE.includes(view)) {
    contenido = (
      <Suspense fallback={null}>
        <RutaEstudiante onSinSesion={() => setView("landing")}>{contenido}</RutaEstudiante>
      </Suspense>
    )
  }

  return (
    <>
      <BarraDesarrollo currentView={view} onViewChange={setView} />
      {contenido}
      <BotonDesarrollo currentView={view} onViewChange={setView} />
    </>
  )
}

export default App
