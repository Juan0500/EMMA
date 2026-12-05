import { useEffect, useMemo, useState } from "react";
import "./skills-panel.css";

const FECHA = new Intl.DateTimeFormat("es-UY", {
  timeZone: "America/Montevideo", day: "2-digit", month: "2-digit", year: "numeric"
});
const PARTES = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Montevideo", day: "2-digit", month: "2-digit", year: "numeric"
});

function fechaClave(fecha) {
  const dia = new Date(fecha);
  if (Number.isNaN(dia.getTime())) return "";
  const partes = PARTES.formatToParts(dia);
  const valor = (tipo) => partes.find((p) => p.type === tipo)?.value || "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}
function sumarDias(iso, dias) {
  const dia = new Date(`${iso}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}
function inicioSemana(iso) {
  const dia = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return sumarDias(iso, -((dia + 6) % 7));
}
function normalizar(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function SkillsPanel({ active, pending, onRequest }) {
  const [actuales, setActuales] = useState([]);
  const [futuras, setFuturas] = useState([]);
  const [vista, setVista] = useState("futuras");
  const [estadoFiltro, setEstadoFiltro] = useState("todos");
  const [fechaFiltro, setFechaFiltro] = useState("todas");
  const [busqueda, setBusqueda] = useState("");
  const [nueva, setNueva] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [cambiando, setCambiando] = useState(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  async function recuperar() {
    const respuesta = await fetch("/api/skills", { cache: "no-store" });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    if (!Array.isArray(datos.actuales) || !Array.isArray(datos.futuras)) {
      throw new Error("La respuesta del catálogo no tiene el formato esperado.");
    }
    setActuales(datos.actuales);
    setFuturas(datos.futuras);
    return datos;
  }

  async function actualizar() {
    setOcupado(true);
    setError("");
    try { await recuperar(); }
    catch (err) { setError(`No se pudieron cargar las habilidades: ${err.message}`); }
    finally { setOcupado(false); }
  }

  useEffect(() => {
    if (active) void actualizar();
  }, [active]);

  const filtradas = useMemo(() => {
    const hoy = fechaClave(new Date());
    const lunes = inicioSemana(hoy);
    const busquedaNormalizada = normalizar(busqueda.trim());
    return futuras.filter((h) => {
      if (estadoFiltro !== "todos" && h.estado !== estadoFiltro) return false;
      const creada = fechaClave(h.creado_en);
      if (fechaFiltro === "hoy" && creada !== hoy) return false;
      if (fechaFiltro === "semana" && (creada < lunes || creada > hoy)) return false;
      if (busquedaNormalizada && !normalizar(`${h.titulo} ${h.id}`).includes(busquedaNormalizada)) return false;
      return true;
    });
  }, [futuras, estadoFiltro, fechaFiltro, busqueda]);

  async function cambiarEstado(h) {
    if (pending) {
      setError("Terminá o cancelá la operación pendiente en el chat antes de modificar un estado.");
      return;
    }
    const siguiente = h.estado === "pendiente" ? "implementada" : "pendiente";
    const advertencia = siguiente === "implementada"
      ? `¿Marcar «${h.titulo}» como implementada?\n\nEsto SOLO actualiza el registro. No crea ni activa ninguna función. Hacelo cuando ya la hayas instalado y probado.`
      : `¿Volver «${h.titulo}» al estado pendiente?`;
    if (!window.confirm(advertencia)) return;
    setCambiando(h.id);
    setError("");
    setMensaje("");
    try {
      const respuesta = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `Marcá la habilidad ${h.id} como ${siguiente}`, responseMode: "rapida" })
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(datos.error || `HTTP ${respuesta.status}`);
      const nuevos = await recuperar();
      if (!nuevos.futuras.some((s) => s.id === h.id && s.estado === siguiente)) {
        throw new Error(datos.reply || "El estado no se actualizó. Revisá el chat.");
      }
      setMensaje(`Habilidad #${h.id}: ${siguiente}. No se instaló ninguna función nueva.`);
    } catch (err) {
      setError(`No se pudo actualizar: ${err.message}`);
    } finally {
      setCambiando(null);
    }
  }

  function enviarSolicitud(event) {
    event.preventDefault();
    const titulo = nueva.trim();
    if (titulo.length < 4 || titulo.length > 140) {
      setError("Describí la habilidad en 4 a 140 caracteres.");
      return;
    }
    if (pending) {
      setError("Primero confirmá o cancelá tu operación pendiente en el chat.");
      return;
    }
    setError("");
    onRequest(titulo); // Abre el chat con el texto; todavía NO guarda la propuesta.
    setNueva("");
  }

  const pendientes = futuras.filter((s) => s.estado === "pendiente").length;
  const implementadas = futuras.filter((s) => s.estado === "implementada").length;
  return (
    <section className="emma-skills-panel" aria-label="Administrar habilidades de EMMA">
      <div className="emma-skills-heading">
        <div><h3>Habilidades de EMMA</h3><p>Capacidades actuales y mejoras para desarrollar después.</p></div>
        <button type="button" onClick={() => void actualizar()} disabled={ocupado || cambiando !== null}>
          {ocupado ? "Cargando…" : "Actualizar"}
        </button>
      </div>
      <div className="emma-skills-counters" aria-label="Resumen de habilidades">
        <span><strong>{actuales.length}</strong> actuales</span>
        <span><strong>{pendientes}</strong> pendientes</span>
        <span><strong>{implementadas}</strong> marcadas</span>
      </div>
      <div className="emma-skills-tabs" role="group" aria-label="Tipo de habilidad">
        <button type="button" className={vista === "futuras" ? "selected" : ""} onClick={() => setVista("futuras")} aria-pressed={vista === "futuras"}>Por aprender</button>
        <button type="button" className={vista === "actuales" ? "selected" : ""} onClick={() => setVista("actuales")} aria-pressed={vista === "actuales"}>Ya disponibles</button>
      </div>
      {error && <p className="emma-skills-error" role="alert">{error}</p>}
      {mensaje && <p className="emma-skills-success" role="status">{mensaje}</p>}
      {vista === "actuales" ? (
        <div className="emma-skills-list">
          {!actuales.length && !ocupado && <p className="emma-skills-empty">No pude cargar habilidades actuales.</p>}
          {actuales.map((h) => (
            <article className="emma-skill-item" key={h.id}>
              <div><strong>{h.titulo}</strong><small>{h.categoria}</small></div>
              <p>{h.descripcion}</p>
            </article>
          ))}
        </div>
      ) : (
        <>
          <div className="emma-skills-filters">
            <label>Estado
              <select value={estadoFiltro} onChange={(e) => setEstadoFiltro(e.target.value)}>
                <option value="todos">Todos</option><option value="pendiente">Pendientes</option><option value="implementada">Marcadas implementadas</option>
              </select>
            </label>
            <label>Fecha de solicitud
              <select value={fechaFiltro} onChange={(e) => setFechaFiltro(e.target.value)}>
                <option value="todas">Todas</option><option value="hoy">Hoy</option><option value="semana">Esta semana</option>
              </select>
            </label>
            <label className="emma-skills-search">Buscar
              <input type="search" value={busqueda} maxLength={80} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o número" />
            </label>
          </div>
          <div className="emma-skills-list" aria-live="polite">
            {!filtradas.length && !ocupado && <p className="emma-skills-empty">No hay solicitudes con estos filtros.</p>}
            {filtradas.map((h) => (
              <article className="emma-skill-item" key={h.id}>
                <div className="emma-skill-line">
                  <div><strong>#{h.id} · {h.titulo}</strong><small>Solicitada: {FECHA.format(new Date(h.creado_en))}</small></div>
                  <span className={`emma-skill-state ${h.estado}`}>{h.estado === "implementada" ? "Marcada implementada" : "Pendiente"}</span>
                </div>
                <button type="button" className="emma-skill-change" disabled={ocupado || cambiando !== null || Boolean(pending)} onClick={() => void cambiarEstado(h)}>
                  {cambiando === h.id ? "Actualizando…" : h.estado === "pendiente" ? "Marcar implementada" : "Volver a pendiente"}
                </button>
              </article>
            ))}
          </div>
          <form className="emma-skill-create" onSubmit={enviarSolicitud}>
            <label htmlFor="emma-skill-request">Solicitar una habilidad nueva</label>
            <input id="emma-skill-request" value={nueva} maxLength={140} onChange={(e) => setNueva(e.target.value)} placeholder="Ej.: recordarme cumpleaños" />
            <button type="submit" disabled={Boolean(pending)}>Preparar en el chat</button>
            <small>EMMA pedirá confirmación antes de anotarla. No se instalará automáticamente.</small>
          </form>
        </>
      )}
      <p className="emma-skills-note">“Implementada” es una marca manual. Solo la verificación del código confirma que la habilidad realmente funciona.</p>
    </section>
  );
}
