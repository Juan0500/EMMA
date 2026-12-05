const kinds=new Set(['tasks','movements','balance','supermercado_chat','modulos_chat','registros_chat','lugares_chat','music_library','context_rules','skills','perfil']);
export function conversationResult(view){
 if(!kinds.has(view?.kind))return null;
 if(view.kind==='balance')return 'Saldo: '+(Number(view.saldo??0)/100).toFixed(2)+' UYU. Ingresos: '+(Number(view.ingresos??0)/100).toFixed(2)+' UYU. Gastos: '+(Number(view.gastos??0)/100).toFixed(2)+' UYU.';
 const items=view.items||view.playlists||view.actuales||view.futuras||[];
 const lines=items.slice(0,15).map(x=>{
  if(view.kind==='registros_chat')return '#'+x.id+': '+Object.entries(x.datos||{}).map(([k,v])=>k+': '+String(v)).join(', ');
  const amount=x.monto_centavos??(view.kind==='movements'?x.monto:undefined);
  return (x.id?'#'+x.id+' · ':'')+(x.descripcion||x.nombre||x.titulo||x.valor||x.accion||'')+(x.fecha?' · '+x.fecha:'')+(x.cantidad?' · '+x.cantidad+' '+(x.unidad||''):'')+(amount!==undefined?' · '+(Number(amount)/100).toFixed(2)+' UYU':'')+(view.kind==='supermercado_chat'?(x.recogido?' · recogido':' · pendiente'):'')+(x.url?' · '+x.url:'');
 });
 if(view.kind==='supermercado_chat')lines.push('Recogidos: '+(view.totales?.recogidos||0)+'. Total recogido: '+((view.totales?.recogido_uyu_centavos||0)/100).toFixed(2)+' UYU.');
 return lines.join('\n')||'Todavía no hay registros para esta consulta.';
}
