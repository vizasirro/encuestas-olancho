'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../utils/supabase/client';

function fechaHora(valor) {
  if (!valor) return 'Sin cambios registrados';
  return new Intl.DateTimeFormat('es-HN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Tegucigalpa' }).format(new Date(valor));
}

export default function EncuestaActivaPage() {
  const router = useRouter();
  const [perfil, setPerfil] = useState(null);
  const [filas, setFilas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [edicion, setEdicion] = useState({});

  const cargar = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/login'); return; }
    const { data: perfilData, error: perfilError } = await supabase.rpc('obtener_mi_perfil');
    const p = Array.isArray(perfilData) ? perfilData[0] : null;
    if (perfilError || !p || !['ADMIN_GENERAL', 'ADMIN_ENCUESTAS', 'JEFE_ENCUESTADORES'].includes(p.rol)) {
      router.replace('/panel'); return;
    }
    const { data, error: rpcError } = await supabase.rpc('listar_control_encuesta_activa');
    if (rpcError) throw rpcError;
    setPerfil(p);
    setFilas(Array.isArray(data) ? data : []);
  }, [router]);

  useEffect(() => {
    let activo = true;
    cargar().catch(e => activo && setError(e?.message || 'No fue posible cargar el control de encuestadores.')).finally(() => activo && setLoading(false));
    return () => { activo = false; };
  }, [cargar]);

  const grupos = useMemo(() => Object.values(filas.reduce((acc, fila) => {
    const clave = fila.establecimiento_codigo;
    if (!acc[clave]) acc[clave] = { ...fila, encuestadores: [] };
    acc[clave].encuestadores.push(fila);
    return acc;
  }, {})), [filas]);

  async function cambiarIndividual(fila) {
    const clave = `i-${fila.designacion_id}`;
    setOcupado(clave); setError(''); setMensaje('');
    const supabase = createClient();
    const { error: e } = await supabase.rpc('cambiar_habilitacion_encuestador', { p_designacion_id: fila.designacion_id, p_habilitado: !fila.habilitado_hoy });
    if (e) setError(e.message); else { setMensaje(`Encuestador ${!fila.habilitado_hoy ? 'habilitado' : 'suspendido'} correctamente.`); await cargar(); }
    setOcupado('');
  }

  async function cambiarGrupo(grupo, habilitar) {
    const clave = `g-${grupo.establecimiento_codigo}`;
    if (!window.confirm(`${habilitar ? '¿Habilitar' : '¿Suspender'} a todos los encuestadores de ${grupo.establecimiento_nombre}?`)) return;
    setOcupado(clave); setError(''); setMensaje('');
    const supabase = createClient();
    const { data, error: e } = await supabase.rpc('cambiar_habilitacion_establecimiento', { p_establecimiento_codigo: grupo.establecimiento_codigo, p_habilitado: habilitar });
    if (e) setError(e.message); else { setMensaje(`${data || 0} designaciones actualizadas.`); await cargar(); }
    setOcupado('');
  }

  function localizar(codigo) {
    if (!navigator.geolocation) { setError('Este dispositivo no ofrece ubicación GPS.'); return; }
    setOcupado(`gps-${codigo}`); setError('');
    navigator.geolocation.getCurrentPosition(
      p => { setEdicion(v => ({ ...v, [codigo]: { ...(v[codigo] || {}), latitud: p.coords.latitude, longitud: p.coords.longitude } })); setOcupado(''); },
      () => { setError('No fue posible obtener la ubicación. Revise el permiso de ubicación del navegador.'); setOcupado(''); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }

  async function guardarGeocerca(grupo) {
    const valor = edicion[grupo.establecimiento_codigo] || {};
    const latitud = Number(valor.latitud ?? grupo.latitud);
    const longitud = Number(valor.longitud ?? grupo.longitud);
    const radio = Number(valor.radio ?? grupo.radio_autorizado_m);
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud) || !Number.isInteger(radio)) { setError('Ingrese latitud, longitud y radio válidos.'); return; }
    setOcupado(`geo-${grupo.establecimiento_codigo}`); setError(''); setMensaje('');
    const supabase = createClient();
    const { error: e } = await supabase.rpc('configurar_geocerca_establecimiento', { p_codigo: grupo.establecimiento_codigo, p_latitud: latitud, p_longitud: longitud, p_radio_m: radio });
    if (e) setError(e.message); else { setMensaje(`Geocerca de ${grupo.establecimiento_nombre} actualizada.`); await cargar(); }
    setOcupado('');
  }

  if (loading) return <main className="shell"><section className="loginCard"><p>Cargando encuesta activa…</p></section></main>;
  return <main className="shell"><section className="loginCard" style={{ maxWidth: 1050 }}>
    <div className="badge">ENCUESTAS · OLANCHO</div><h1>Encuesta activa</h1>
    <p>La designación conserva sus metas, vigencia e historial. Esta pantalla controla únicamente la autorización temporal para iniciar encuestas hoy.</p>
    <p><strong>Regla diaria:</strong> todos comienzan suspendidos. Una encuesta ya iniciada puede finalizar aunque después se suspenda al encuestador.</p>
    {mensaje && <p role="status"><strong>{mensaje}</strong></p>}{error && <p role="alert"><strong>{error}</strong></p>}
    {grupos.length === 0 && <p>No hay designaciones vigentes.</p>}
    {grupos.map(grupo => <article key={grupo.establecimiento_codigo} style={{ border: '1px solid #dce6e2', borderRadius: 14, padding: 18, margin: '18px 0' }}>
      <h2 style={{ marginTop: 0 }}>{grupo.establecimiento_nombre}</h2>
      <p><strong>Código:</strong> {grupo.establecimiento_codigo} · <strong>Radio:</strong> {grupo.radio_autorizado_m} m · <strong>Geocerca:</strong> {grupo.geocerca_configurada ? 'Configurada' : 'Pendiente'}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
        <button disabled={!!ocupado} onClick={() => cambiarGrupo(grupo, true)}>HABILITAR A TODOS</button>
        <button disabled={!!ocupado} onClick={() => cambiarGrupo(grupo, false)} style={{ background: '#8f2f2f' }}>SUSPENDER A TODOS</button>
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {grupo.encuestadores.map(fila => <div key={fila.designacion_id} style={{ display: 'grid', gridTemplateColumns: 'minmax(220px,1fr) auto', gap: 12, alignItems: 'center', padding: 12, borderRadius: 10, background: fila.habilitado_hoy ? '#eaf7ef' : '#f7f7f7' }}>
          <div><strong>{fila.nombre}</strong> · {fila.encuestador_id}<br/><small>{fila.tipo_encuesta} · {fila.encuesta_en_curso ? 'Encuesta en curso' : 'Sin encuesta en curso'}<br/>{fila.habilitado_hoy ? 'ACTIVO HOY' : 'SUSPENDIDO'} · {fila.actualizado_por_nombre || 'Sin responsable'} · {fechaHora(fila.actualizado_at)}</small></div>
          <button disabled={!!ocupado} onClick={() => cambiarIndividual(fila)} style={{ background: fila.habilitado_hoy ? '#8f2f2f' : '#17634e' }}>{fila.habilitado_hoy ? 'SUSPENDER' : 'HABILITAR'}</button>
        </div>)}
      </div>
      {perfil?.rol === 'ADMIN_GENERAL' && <details style={{ marginTop: 18 }}><summary><strong>Configurar geocerca</strong></summary>
        <p style={{ fontSize: 13 }}>El GPS se valida solo al iniciar y finalizar; no hay seguimiento continuo. Radio sugerido: 100 m para US y 300 m para hospitales.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
          <input aria-label="Latitud" placeholder="Latitud" value={edicion[grupo.establecimiento_codigo]?.latitud ?? grupo.latitud ?? ''} onChange={e => setEdicion(v => ({ ...v, [grupo.establecimiento_codigo]: { ...(v[grupo.establecimiento_codigo] || {}), latitud: e.target.value } }))}/>
          <input aria-label="Longitud" placeholder="Longitud" value={edicion[grupo.establecimiento_codigo]?.longitud ?? grupo.longitud ?? ''} onChange={e => setEdicion(v => ({ ...v, [grupo.establecimiento_codigo]: { ...(v[grupo.establecimiento_codigo] || {}), longitud: e.target.value } }))}/>
          <input aria-label="Radio en metros" type="number" min="25" max="1000" value={edicion[grupo.establecimiento_codigo]?.radio ?? grupo.radio_autorizado_m} onChange={e => setEdicion(v => ({ ...v, [grupo.establecimiento_codigo]: { ...(v[grupo.establecimiento_codigo] || {}), radio: e.target.value } }))}/>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}><button disabled={!!ocupado} onClick={() => localizar(grupo.establecimiento_codigo)}>USAR MI UBICACIÓN</button><button disabled={!!ocupado} onClick={() => guardarGeocerca(grupo)}>GUARDAR GEOCERCA</button></div>
      </details>}
    </article>)}
    <a className="back" href="/panel">← Volver al panel</a>
  </section></main>;
}
