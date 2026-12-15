'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../utils/supabase/client';

const CURSO_KEY='encuestas_olancho_sesion_en_curso';
async function pendiente(s,user){const {data,error}=await s.rpc('recuperar_mi_encuesta',{p_sesion_id:null});if(error)throw error;return data?{sesion_id:data.id,folio:data.folio,codigo:data.encuesta_codigo,user_id:user.id,url:`/encuestas/${data.encuesta_codigo}?sesion=${data.id}&folio=${encodeURIComponent(data.folio)}&modo=aplicacion`}:null;}
function obtenerUbicacion(){return new Promise((resolve,reject)=>{if(!navigator.geolocation){reject(new Error('Este dispositivo no ofrece ubicación GPS.'));return}navigator.geolocation.getCurrentPosition(p=>resolve({latitud:p.coords.latitude,longitud:p.coords.longitude,precision:p.coords.accuracy}),()=>reject(new Error('No fue posible obtener la ubicación. Active el GPS y autorice el permiso de ubicación del navegador.')),{enableHighAccuracy:true,timeout:20000,maximumAge:0})})}

export default function EncuestadorPage() {
  const router = useRouter();
  const [perfil, setPerfil] = useState(null);
  const [designaciones, setDesignaciones] = useState([]);
  const [seleccion, setSeleccion] = useState('');
  const [loading, setLoading] = useState(true);
  const [designacionesCargadas,setDesignacionesCargadas]=useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [iniciando, setIniciando] = useState(false);
  const [mostrarConsentimiento, setMostrarConsentimiento] = useState(false);
  const [encuestaEnCurso,setEncuestaEnCurso]=useState(null);
  const [descartando,setDescartando]=useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace('/login'); return; }
      try {
        const raw=localStorage.getItem(CURSO_KEY);
        if(raw){
          const guardada=JSON.parse(raw);
          if(guardada?.user_id===user.id)setEncuestaEnCurso(guardada);
          else localStorage.removeItem(CURSO_KEY);
        }
      } catch { try{localStorage.removeItem(CURSO_KEY)}catch{} }
      try{const real=await pendiente(supabase,user);if(!active)return;setEncuestaEnCurso(real);if(real)localStorage.setItem(CURSO_KEY,JSON.stringify(real));else localStorage.removeItem(CURSO_KEY);}catch(e){if(active){setError('No se pudo verificar la encuesta pendiente. Recargue cuando tenga conexión.');} }
      const { data: perfilData, error: perfilError } = await supabase.rpc('obtener_mi_perfil');
      const p = Array.isArray(perfilData) ? perfilData[0] : null;
      if (perfilError || !p) { if (active) setError('No fue posible identificar el perfil del usuario.'); setLoading(false); return; }
      if (!['ENCUESTADOR','JEFE_ENCUESTADORES','ADMIN_ENCUESTAS'].includes(p.rol)) { router.replace('/panel'); return; }
      const { data: asigData, error: asigError } = await supabase.rpc('obtener_mis_designaciones_encuestador_v2');
      if (!active) return;
      setPerfil(p);
      if (asigError) setError('No fue posible leer las designaciones del encuestador.');
      else {
        const lista = Array.isArray(asigData) ? asigData : [];
        setDesignaciones(lista);setDesignacionesCargadas(true);
        if (lista.length === 1) setSeleccion(String(lista[0].id));
      }
      setLoading(false);
    }
    load().catch(()=>{if(active){setError('No se pudo cargar el panel. Recargue cuando tenga conexión.');setLoading(false);}});
    return () => { active = false; };
  }, [router]);

  function continuarEncuesta(){if(encuestaEnCurso?.url)router.push(encuestaEnCurso.url)}
  async function descartarEncuestaPendiente(){
    if(!encuestaEnCurso||descartando)return;
    const ok=window.confirm('¿Descartar esta encuesta pendiente? Se marcará como CANCELADA en el servidor, conservará su folio para trazabilidad y NO se contará como enviada.');
    if(!ok)return;
    setError('');setMensaje('');setDescartando(true);
    const supabase=createClient();
    const {data,error:e}=await supabase.rpc('cancelar_encuesta_pendiente',{p_sesion_id:encuestaEnCurso.sesion_id});
    if(e){
      setError(`No fue posible cancelar la encuesta pendiente en el servidor. No se ha eliminado del teléfono. ${e.message||''}`.trim());
      setDescartando(false);
      return;
    }
    if(data!==true){
      setError('La sesión ya no está EN CURSO o no pertenece a este usuario. No se eliminó el avance local para evitar pérdida de información.');
      setDescartando(false);
      return;
    }
    try{
      localStorage.removeItem(CURSO_KEY);
      if(encuestaEnCurso?.sesion_id)localStorage.removeItem(`encuestas_olancho_avance_${encuestaEnCurso.sesion_id}`);
    }catch{}
    setEncuestaEnCurso(null);
    setMostrarConsentimiento(false);
    setMensaje('Encuesta pendiente cancelada correctamente y retirada de este teléfono. Ya puede iniciar una NUEVA ENCUESTA.');
    setDescartando(false);
  }
  function solicitarConsentimiento(){if(encuestaEnCurso){setError('Ya existe una encuesta en curso. Debe continuarla o descartarla antes de iniciar otra.');return}if(!seleccion){setError('Seleccione la designación con la que realizará la encuesta.');return}setError('');setMensaje('');setMostrarConsentimiento(true)}
  function noAceptaParticipar(){setMostrarConsentimiento(false);setError('');setMensaje('La persona no aceptó participar. No se creó ninguna encuesta ni se contabilizó respuesta.')}
  async function aceptaParticipar(){if(encuestaEnCurso){setMostrarConsentimiento(false);setError('Ya existe una encuesta en curso. Continúela o descártela antes de iniciar otra.');return}if(!seleccion){setError('Seleccione la designación con la que realizará la encuesta.');setMostrarConsentimiento(false);return}setError('');setMensaje('Obteniendo ubicación para validar el establecimiento…');setIniciando(true);const supabase=createClient();const{data:{user}}=await supabase.auth.getUser();if(!user){router.replace('/login');return}try{const real=await pendiente(supabase,user);if(real){setEncuestaEnCurso(real);setMostrarConsentimiento(false);setError('Existe una encuesta pendiente en el servidor. Continúela.');return}const gps=await obtenerUbicacion();const{data,error:rpcError}=await supabase.rpc('iniciar_encuesta_asignada',{p_designacion_id:Number(seleccion),p_latitud:gps.latitud,p_longitud:gps.longitud,p_precision_m:gps.precision});const sesion=Array.isArray(data)?data[0]:null;if(rpcError||!sesion){setError(rpcError?.message||'No fue posible iniciar la encuesta.');return}const url=`/encuestas/${sesion.encuesta_codigo}?sesion=${sesion.sesion_id}&folio=${encodeURIComponent(sesion.folio)}&modo=aplicacion`;try{localStorage.setItem(CURSO_KEY,JSON.stringify({url,sesion_id:sesion.sesion_id,folio:sesion.folio,codigo:sesion.encuesta_codigo,user_id:user.id}))}catch{}router.push(url)}catch(e){setError(e?.message||'No se pudo confirmar el inicio. Recargue el panel para recuperar una posible encuesta pendiente.')}finally{setMensaje('');setIniciando(false)}}

  if (loading) return <main className="shell"><section className="loginCard"><p>Preparando módulo del encuestador…</p></section></main>;

  return <main className="shell"><section className="loginCard" style={{maxWidth:'760px'}}>
    <div className="badge">ENCUESTAS · OLANCHO</div><h1>Aplicar encuestas</h1>
    {perfil?.nombre && <p><strong>Nombre:</strong> {perfil.nombre}</p>}
    {perfil?.rol==='ADMIN_ENCUESTAS'&&<p><strong>Perfil acumulable:</strong> Administrador de Encuestas · Jefe de Encuestadores · Encuestador.</p>}
    {encuestaEnCurso&&<div style={{border:'2px solid #17634e',borderRadius:14,padding:20,margin:'18px 0',background:'#f7faf9'}}><h2 style={{marginTop:0}}>Encuesta en curso</h2><p>Hay una encuesta que todavía no ha sido finalizada. Puede continuarla o cancelarla para iniciar una nueva.</p>{encuestaEnCurso.folio&&<p><strong>Folio:</strong> {encuestaEnCurso.folio}</p>}<div style={{display:'grid',gap:10}}><button type="button" disabled={descartando} onClick={continuarEncuesta} style={{width:'100%',padding:16,fontSize:18}}>CONTINUAR ENCUESTA</button><button type="button" disabled={descartando} onClick={descartarEncuestaPendiente} style={{width:'100%',padding:14,fontSize:16,background:'#fff',color:'#173d33',border:'2px solid #17634e'}}>{descartando?'CANCELANDO…':'DESCARTAR ENCUESTA PENDIENTE'}</button></div><p style={{fontSize:13,color:'#647a74',marginBottom:0}}>Al descartar, la sesión se marca CANCELADA en el servidor, conserva su folio para trazabilidad y no se contabiliza como enviada.</p></div>}
    {designaciones.length > 0 ? <>
      <label style={{display:'block',fontWeight:700,margin:'18px 0 8px'}}>Designación para esta encuesta</label>
      <select value={seleccion} disabled={!!encuestaEnCurso} onChange={e=>{setSeleccion(e.target.value);setMostrarConsentimiento(false);setMensaje('');setError('')}} style={{width:'100%',padding:'12px'}}><option value="">Seleccione designación</option>{designaciones.map(d => <option key={d.id} value={d.id}>{d.establecimiento_nombre} · {d.tipo_encuesta==='AMBULATORIA'?'Atención Ambulatoria':'Hospitalización / Internamiento'} · {d.realizadas||0} de {d.meta_encuestas||'—'}</option>)}</select>
      {seleccion&&(()=>{const d=designaciones.find(x=>String(x.id)===seleccion);return d?<div style={{border:'1px solid #dce6e2',borderRadius:14,padding:18,margin:'20px 0'}}><p><strong>ID:</strong> {d.encuestador_id}</p><p><strong>Establecimiento:</strong> {d.establecimiento_nombre}</p><p><strong>Tipo:</strong> {d.tipo_encuesta==='AMBULATORIA'?'Atención Ambulatoria':'Hospitalización / Internamiento'}</p><p><strong>Inicio:</strong> {d.fecha_inicio_programada||'—'}</p><p><strong>Meta asignada:</strong> {d.meta_encuestas||'—'} encuestas</p><p><strong>Realizadas:</strong> {d.realizadas||0}</p><p><strong>Pendientes:</strong> {d.meta_encuestas?Math.max(0,d.meta_encuestas-(d.realizadas||0)):'—'}</p></div>:null})()}
      {!mostrarConsentimiento?<button type="button" onClick={solicitarConsentimiento} disabled={!seleccion||!!encuestaEnCurso} style={{width:'100%',fontSize:18,padding:16}}>NUEVA ENCUESTA</button>:<div role="dialog" aria-labelledby="titulo-consentimiento" style={{border:'2px solid #17634e',borderRadius:14,padding:20,marginTop:18,background:'#f7faf9'}}><h2 id="titulo-consentimiento" style={{marginTop:0}}>Aviso de anonimato y participación voluntaria</h2><p style={{fontWeight:800}}>El encuestador debe leer textualmente lo siguiente antes de iniciar:</p><div style={{background:'#fff',border:'1px solid #dce6e2',borderRadius:12,padding:16,fontSize:17,lineHeight:1.55}}>“Esta encuesta es anónima. Sus respuestas no incluirán su nombre, número de identidad ni información que permita identificarle. Su participación es voluntaria. Puede decidir no participar y esto no afectará de ninguna manera la atención que recibe. Sus respuestas serán utilizadas únicamente para evaluar y mejorar la calidad de la atención.”</div><p style={{fontWeight:800,marginTop:18}}>Después de leer el aviso, pregunte: ¿Acepta participar en la encuesta?</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:10}}><button type="button" onClick={aceptaParticipar} disabled={iniciando} style={{padding:14}}>{iniciando?'INICIANDO…':'SÍ, ACEPTA PARTICIPAR'}</button><button type="button" onClick={noAceptaParticipar} disabled={iniciando} style={{padding:14,background:'#fff',color:'#173d33',border:'2px solid #17634e'}}>NO ACEPTA PARTICIPAR</button></div><p style={{fontSize:13,color:'#647a74',marginBottom:0}}>La sesión se crea únicamente después de seleccionar “Sí, acepta participar”.</p></div>}
    </>:<p role="alert">{designacionesCargadas?'No tiene designaciones activas. El Administrador de Encuestas o el Jefe de Encuestadores debe asignarle establecimiento, tipo de encuesta, fecha de inicio y número total de encuestas.':'No se pudo confirmar la disponibilidad de designaciones.'}</p>}
    {mensaje&&<p role="status" style={{marginTop:18}}><strong>{mensaje}</strong></p>}{error&&<p role="alert" style={{marginTop:18}}>{error}</p>}<a className="back" href="/panel">← Volver al panel</a>
  </section></main>;
}
