import { Link } from 'react-router-dom'

const paths = {
 chart: <><path d="M3 3v18h18M7 16v-4m5 4V7m5 9v-7"/></>,
 download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
 dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>,
 lots: <><path d="M3 11 12 5l9 6v9H3z"/><path d="M8 20v-6h8v6M12 5V3"/></>,
 sales: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
 settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="8"/></>,
 plus: <path d="M12 5v14M5 12h14"/>,
 back: <path d="m14 6-6 6 6 6M8 12h13"/>,
 arrow: <path d="M9 6l6 6-6 6"/>,
 wallet: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/></>,
 bird: <><path d="M4 15c4 2 7 0 8-4l1-4c1-2 4-2 5 0l3 1-3 2v3a7 7 0 0 1-7 7H8l-4-5Z"/><path d="M10 20v2m4-2v2M16 8h.01M12 7l-1-3m3 1 1-2"/></>,
 info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7h.01"/></>,
 alert: <><path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/></>,
 check: <path d="m5 12 4 4L19 6"/>,
 refresh: <><path d="M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5"/></>,
 users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3m1-15a3 3 0 0 1 0 6m3 9v-3a5 5 0 0 0-3-5"/></>,
 calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></>,
 minus: <path d="M5 12h14"/>,
 logout: <><path d="M11 4H4v16h7M14 8l4 4-4 4m4-4H8"/></>,
 box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10"/></>,
}
export function Icon({ name, size = 20, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.info}</svg>
}
export function Brand() {
  return <Link to="/" className="brand" aria-label="Élevage, accueil"><span className="brand-mark"><Icon name="bird" size={25}/></span><span><b>Élevage</b><small>Gestion avicole</small></span></Link>
}
export function BackLink({ to='/', children='Retour' }) {
  return <Link to={to} className="back-link"><Icon name="back" size={17}/>{children}</Link>
}
export function PageHeader({ title, subtitle, eyebrow, back, action, status }) {
  return <header className="page-heading">
    <div className="page-heading-copy">
      {back && <BackLink to={back.to}>{back.label}</BackLink>}
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    <div className="page-heading-actions">{status}{action}</div>
  </header>
}
export function Panel({title, subtitle, action, children, className=''}) {
  return <section className={'panel '+className}>
    {(title||subtitle||action) && <header className="panel-header"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action&&<div className="panel-actions">{action}</div>}</header>}
    {children}
  </section>
}
export function Stat({label,value,detail,icon,kind=''}) {
  return <article className={'stat-card '+kind}><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon name={icon||'box'} size={19}/></span></div><strong className="stat-value">{value}</strong>{detail&&<span className="stat-detail">{detail}</span>}</article>
}
export function EmptyState({title,description,action,icon='box'}) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={25}/></span><h3>{title}</h3>{description&&<p>{description}</p>}{action}</div>
}
export function ErrorState({title='Impossible de charger les données',message,onRetry}) {
  return <div className="error-state" role="alert"><span className="empty-icon"><Icon name="alert" size={24}/></span><h3>{title}</h3><p>{message || 'Réessayez dans quelques instants.'}</p>{onRetry&&<button className="btn-secondaire" onClick={onRetry}><Icon name="refresh" size={16}/>Réessayer</button>}</div>
}
export function FormError({message}) { return message ? <div className="form-error" role="alert"><Icon name="alert" size={18}/><span>{message}</span></div> : null }
export function FormFooter({cancel,children}) { return <div className="form-footer"><Link className="btn-secondaire" to={cancel||'/'}>Annuler</Link>{children}</div> }
