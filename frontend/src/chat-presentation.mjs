import kinds from '../../backend/interaction-views.json' with {type:'json'};
export const INTERACTION_VIEWS=new Set(kinds);
export const isInteractionView=view=>INTERACTION_VIEWS.has(view?.kind);
export const isNavigationCommand=raw=>/^\/(?:ayuda|guia|tour|formulario|opciones)(?:\s|$)/i.test(String(raw||'').trim())||/^\/accion\s+[a-z_]+\s*$/i.test(String(raw||'').trim());
export function conversationOnly(messages){return messages.filter(m=>m.view?.kind!=='tour_chat'&&!(m.role==='user'&&isNavigationCommand(m.content)));}
