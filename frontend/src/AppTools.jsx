export default function AppTools({onAsk,onOpen,disabled}){
 return <div className="app-tools"><div className="tools-bar" aria-label="Herramientas de EMMA">
 <button disabled={disabled} onClick={()=>onOpen('skills')}>Habilidades</button>
 <button disabled={disabled} onClick={()=>onOpen('documents')}>Documentos</button>
 <button className="tools-help" disabled={disabled} onClick={()=>onAsk('/ayuda')}>Ayuda · EMMA</button>
 </div></div>;
}
